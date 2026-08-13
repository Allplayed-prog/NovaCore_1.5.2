import "dotenv/config";
import {
  Client, GatewayIntentBits, Partials, EmbedBuilder,
  PermissionFlagsBits, ChannelType,
  ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle
} from "discord.js";
import {
  joinVoiceChannel, createAudioPlayer, createAudioResource,
  AudioPlayerStatus, NoSubscriberBehavior, getVoiceConnection, entersState, VoiceConnectionStatus, StreamType
} from "@discordjs/voice";
import ffmpegPath from "ffmpeg-static";
import { spawn } from "node:child_process";
import Parser from "rss-parser";
import db, { ensureUser, addXp, addBalance, topUsers, setConfig, getConfig } from "./db.js";

const parser = new Parser();

const HELP = {
  community: ["profile","rank","leaderboard","balance","daily","birthday","afk","reminder add","suggest","report","avatar","user","server","channel","role","invite","invites"],
  music: ["play","playing","queue","skip","pause","resume","stop","leave","rewind","seek","shuffle","radio play","radio status","podcast","playlists create","playlists add","playlists show","playlists play","playlists delete"],
  moderation: ["announce","pin","poll","kick","ban","unban","timeout","untimeout","warn","warnings","purge","ticket open","ticket close","giveaway","say"],
  fun: ["meme","fish","coin","blackjack","8ball","gif","character","hug","highfive","poke","pat","cuddle","kiss","slap","item shop","item use"],
  media: ["reddit subreddit","reddit user","youtube channel","youtube video"],
  lfg: ["setup-lfg-channel","lfg"],
  utility: ["help","commands","ping","setup","setup-list","setup-all"]
};

function helpMenu(category="community"){
  const labels={community:"👤 Profile & Community",music:"🎵 Music & Audio",moderation:"🛡️ Moderation & Tickets",fun:"🎮 Fun & Economy",media:"🌐 Media & Lookup",lfg:"🔎 LFG",utility:"🧰 Utility"};
  const embed=emb(`NovaCore • ${labels[category]}`, HELP[category].map(x=>`/${x}`).join("\\n"),0xff5a36)
    .setFooter({text:"Choose another category below"});
  const select=new StringSelectMenuBuilder()
    .setCustomId("novacore_help")
    .setPlaceholder("Choose command category")
    .addOptions(Object.entries(labels).map(([value,label])=>({label,value,default:value===category})));
  return {embeds:[embed],components:[new ActionRowBuilder().addComponents(select)]};
}


const musicSearchCache = new Map();

const QOTD_BANK = [
  "What game could you play for 1,000 hours without getting bored?",
  "Which game has the best soundtrack?",
  "What is the most underrated game you have played?",
  "PC, PlayStation, Xbox, Nintendo or mobile — and why?",
  "Which upcoming game are you most excited for?",
  "What was the first game you ever loved?",
  "Which game deserves a remake?",
  "Who is your favourite video-game character?",
  "What game has the best multiplayer?",
  "If you could live inside one game world, which one would you choose?"
];

const QUIZ_BANK = [
  {q:"Which company created Minecraft?",options:["Mojang","Valve","Epic Games","Rockstar Games"],correct:0},
  {q:"What is the main currency in Fortnite called?",options:["Coins","V-Bucks","Credits","Robux"],correct:1},
  {q:"Which game features the map Summoner's Rift?",options:["Valorant","League of Legends","Overwatch 2","Dota Underlords"],correct:1},
  {q:"Which studio develops Grand Theft Auto?",options:["Rockstar Games","Mojang","Riot Games","Bungie"],correct:0},
  {q:"In Counter-Strike, how many players are normally on one competitive team?",options:["4","5","6","8"],correct:1},
  {q:"Which company makes the PlayStation?",options:["Nintendo","Microsoft","Sony","Sega"],correct:2}
];


async function searchMusicPreview(query, limit=5){
  const country=(process.env.MUSIC_COUNTRY || "ZA").toUpperCase();
  const url=`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=${limit}&country=${country}`;
  const res=await fetch(url,{headers:{"User-Agent":"NovaHub/0.9"}});
  if(!res.ok) throw new Error(`Music search failed (${res.status})`);
  const data=await res.json();
  return (data.results||[]).filter(x=>x.previewUrl).map(x=>({
    title:x.trackName||"Unknown track",
    artist:x.artistName||"Unknown artist",
    album:x.collectionName||"",
    previewUrl:x.previewUrl,
    artwork:x.artworkUrl100||null,
    storeUrl:x.trackViewUrl||null
  }));
}

async function connectToMemberVoice(interaction){
  const vc=memberVoice(interaction);
  if(!vc) throw new Error("Join a voice channel first.");
  let conn=getVoiceConnection(interaction.guild.id);

  if(!conn){
    conn=joinVoiceChannel({
      channelId:vc.id,
      guildId:interaction.guild.id,
      adapterCreator:interaction.guild.voiceAdapterCreator,
      selfDeaf:true
    });
  }else if(conn.joinConfig.channelId!==vc.id){
    conn.destroy();
    conn=joinVoiceChannel({
      channelId:vc.id,
      guildId:interaction.guild.id,
      adapterCreator:interaction.guild.voiceAdapterCreator,
      selfDeaf:true
    });
  }

  try{
    await entersState(conn,VoiceConnectionStatus.Ready,15_000);
  }catch{
    try{conn.destroy();}catch{}
    throw new Error("Could not establish a ready Discord voice connection.");
  }

  const subscription=conn.subscribe(getOrCreatePlayer(interaction.guild.id).player);
  if(!subscription) throw new Error("Could not subscribe the audio player to voice.");
  return {vc,conn};
}

async function searchAndPlay(interaction,query){
  await connectToMemberVoice(interaction);
  const results=await searchMusicPreview(query,5);
  if(!results.length) throw new Error("No playable music result was found.");

  const first=results[0];
  const q=await queueTrack(interaction.guild,{
    url:first.previewUrl,
    title:`${first.artist} — ${first.title}`,
    artist:first.artist,
    artwork:first.artwork,
    storeUrl:first.storeUrl
  });

  const title=q.queued?"📜 ADDED TO QUEUE":"🎵 NOW PLAYING";
  const description=q.queued
    ? `**${first.title}**\n${first.artist}\n\nQueue position: **${q.position}**`
    : `**${first.title}**\n${first.artist}${first.album?`\nAlbum: ${first.album}`:""}\n\n*Official catalogue preview*`;

  const e=emb(title,description,0x5865F2);
  if(first.artwork) e.setThumbnail(first.artwork);

  const components=[];
  if(first.storeUrl){
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel("Open track").setEmoji("🔗").setURL(first.storeUrl).setStyle(ButtonStyle.Link)
    ));
  }

  return {track:first,embed:e,components};
}

function musicPanel(){
  const e=new EmbedBuilder()
    .setTitle("🎧 NOVAHUB MUSIC CENTER")
    .setDescription(
`Join a voice channel and control HUB from this panel.

### 🔎 Play music
Press **Search Song** or use:
\`/play song:<artist or title>\`

### 🎛️ Player
Use the controls below for pause, resume, skip, stop and queue.

### 🧪 No sound?
Press **Voice Test**. HUB will play a 2-second test tone.
If you hear it, Discord voice works and the problem is the selected audio source.

> Search uses official catalogue previews. Direct legal radio/audio streams can be played with \`/playurl\`.`)
    .addFields(
      {name:"🎵 Search",value:"Song title or artist",inline:true},
      {name:"📜 Queue",value:"Tracks continue automatically",inline:true},
      {name:"🔊 Auto Join",value:"HUB joins your current voice",inline:true}
    )
    .setColor(0x5865F2)
    .setFooter({text:"NovaHub • Music System"})
    .setTimestamp();

  return {
    embeds:[e],
    components:[
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("music_search_btn").setLabel("Search Song").setEmoji("🔎").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("music_voice_test_btn").setLabel("Voice Test").setEmoji("🧪").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("music_now_btn").setLabel("Now Playing").setEmoji("🎶").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("music_queue_btn").setLabel("Queue").setEmoji("📜").setStyle(ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("music_pause_btn").setLabel("Pause").setEmoji("⏸️").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("music_resume_btn").setLabel("Resume").setEmoji("▶️").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("music_skip_btn").setLabel("Skip").setEmoji("⏭️").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("music_stop_btn").setLabel("Stop").setEmoji("⏹️").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("music_leave_btn").setLabel("Leave").setEmoji("👋").setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

function birthdayPanel(){
  return {
    embeds:[emb("🎂 BIRTHDAYS",`Add your birthday and HUB can announce it in this channel.\n\nPress **Set Birthday** below.`,0xE91E63)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("birthday_set_btn").setLabel("Set Birthday").setEmoji("🎂").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("birthday_help_btn").setLabel("How it works").setEmoji("❓").setStyle(ButtonStyle.Secondary)
    )]
  };
}

function countingPanel(){
  return {
    embeds:[emb("🔢 COUNTING",`Count upward one number at a time.\n\n• Start with **1**\n• Do not count twice in a row\n• Wrong number = reset`,0x3498DB)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("counting_rules_btn").setLabel("Rules").setEmoji("📖").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("counting_status_btn").setLabel("Current Number").setEmoji("🔢").setStyle(ButtonStyle.Primary)
    )]
  };
}

function starboardPanel(){
  return {
    embeds:[emb("⭐ STARBOARD",`Great messages can appear here when they receive enough ⭐ reactions.`,0xF1C40F)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("starboard_help_btn").setLabel("How it works").setEmoji("⭐").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("starboard_status_btn").setLabel("Threshold").setEmoji("⚙️").setStyle(ButtonStyle.Primary)
    )]
  };
}

function suggestionPanel(){
  return {
    embeds:[emb("💡 COMMUNITY SUGGESTIONS",
`Have an idea that could improve **NovaHub**?

Press the button below. Your suggestion will be posted for community voting and staff can mark it as **Accepted**, **Planned** or **Denied**.

Please keep suggestions clear, useful and respectful.`,0x3498DB)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("suggest_open_modal").setLabel("Submit Suggestion").setEmoji("💡").setStyle(ButtonStyle.Primary)
    )]
  };
}

function proTicketPanel(){
  return {
    embeds:[emb("🛟 NOVAHUB HELP CENTER",
`Choose the type of private ticket you need.

**Support** — server/bot help
**Report** — privately report a member/problem
**Appeal** — moderation appeal
**Bug** — something in HUB is broken

A private channel will be created for you and the team.`,0xE67E22)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("ticket_type:support").setLabel("Support").setEmoji("🎫").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("ticket_type:report").setLabel("Report").setEmoji("🚨").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("ticket_type:appeal").setLabel("Appeal").setEmoji("⚖️").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("ticket_type:bug").setLabel("Bug").setEmoji("🐛").setStyle(ButtonStyle.Success)
    )]
  };
}


function renderWelcomeMessage(member){
  const memberCount=member.guild.memberCount;
  return `# 👋 Willkommen bei NovaHub!

Hey ${member}, schön, dass du da bist!

Du bist unser **${memberCount}. Mitglied**.

## Bitte starte hier:
📜 Lies dir die **Regeln** durch  
🎭 Wähle deine **Gaming-, Ping- und Farbrollen**  
📝 Stell dich gerne in **VORSTELLUNG** kurz vor  
💬 Komm danach in die **LOUNGE** und lern die Community kennen  
🎫 Bei Fragen kannst du jederzeit ein Ticket im Bereich **SUPPORT** erstellen.

Wir wünschen dir viel Spaß bei **NovaHub**!`;
}

function welcomePanel(guild){
  return {
    embeds:[emb(`👋 WELCOME TO ${guild.name.toUpperCase()}`,
`Welcome to **${guild.name}**!

### Start here
📜 Read the rules
🎭 Pick your game/community roles
🤖 Use \`/help\` for HUB commands
🎮 Find players through the LFG Hub
🏆 Chat and earn XP, levels and coins
💡 Submit ideas through Suggestions
🎫 Use the Help Center if you need staff

Have fun and treat everyone with respect.`,0x57F287)],
    components:[mainCommandPanel()]
  };
}

function teamTaskPanel(){
  return {
    embeds:[emb("📋 TEAM TASK BOARD",
`Keep staff work organised here.

Commands:
\`/task add\` — create and optionally assign a task
\`/task list\` — show open tasks
\`/task done\` — complete a task
\`/task remove\` — delete a task

Use this for moderation jobs, events, server improvements and follow-ups.`,0x5865F2)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("task_list_button").setLabel("Open Tasks").setEmoji("📋").setStyle(ButtonStyle.Primary)
    )]
  };
}

function streamPanel(){
  return {
    embeds:[emb("📺 STREAMS & VIDEO",
`Share approved YouTube, Twitch, Kick or other stream links.

Use:
\`/stream post platform:<...> title:<...> url:<...>\`

For YouTube links, HUB can also read public oEmbed information when a direct video URL is supplied to the YouTube command.`,0xE74C3C)]
  };
}

async function createQotdPost(channel){
  const question=random(QOTD_BANK);
  const row=new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("qotd_answer_modal").setLabel("Answer").setEmoji("💬").setStyle(ButtonStyle.Primary)
  );
  return channel.send({embeds:[emb("❓ QUESTION OF THE DAY",question,0x9B59B6)],components:[row]});
}

async function createQuizPost(channel){
  const q=random(QUIZ_BANK);
  const key=Math.random().toString(36).slice(2,8);
  setConfig(channel.guild.id,`quiz_${key}`,String(q.correct));
  const buttons=q.options.map((label,idx)=>
    new ButtonBuilder().setCustomId(`quiz_answer:${key}:${idx}`).setLabel(label.slice(0,80)).setStyle(ButtonStyle.Secondary)
  );
  return channel.send({
    embeds:[emb("🧠 NOVAHUB GAMING QUIZ",q.q,0xF1C40F)],
    components:[new ActionRowBuilder().addComponents(...buttons)]
  });
}

async function postMajorGamingNews(guild){
  const channelId=getConfig(guild.id,"gaming_news_channel");
  if(!channelId) return 0;
  const ch=await guild.channels.fetch(channelId).catch(()=>null);
  if(!ch?.isTextBased()) return 0;

  const query=encodeURIComponent('gaming (announcement OR acquired OR acquisition OR showcase OR delayed OR delay OR launch OR released OR shuts down OR cancelled OR major update)');
  const feedUrl=`https://news.google.com/rss/search?q=${query}&hl=en&gl=US&ceid=US:en`;
  const feed=await parser.parseURL(feedUrl);
  const cutoff=Date.now()-1000*60*60*18;
  let sent=0;
  for(const item of (feed.items||[]).slice(0,12).reverse()){
    const ts=item.pubDate?new Date(item.pubDate).getTime():Date.now();
    if(ts<cutoff) continue;
    const id=Buffer.from(item.link||item.title||"").toString("base64").slice(0,80);
    if(getConfig(guild.id,`news_${id}`)) continue;
    const title=item.title||"Gaming news";
    if(!/(announce|acqui|showcase|delay|launch|release|shut|cancel|major|million|billion|studio|console|game pass|playstation|xbox|nintendo|steam|epic)/i.test(title)) continue;
    await ch.send({embeds:[emb("🎮 MAJOR GAMING NEWS",`**${title}**\n\n${item.link||""}`,0x2ECC71)]}).catch(()=>{});
    setConfig(guild.id,`news_${id}`,"1");
    sent++;
    if(sent>=3) break;
  }
  return sent;
}

const client = new Client({
  intents:[
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates
  ],
  partials:[Partials.Channel]
});

const players = new Map();
const xpCooldowns = new Map();
const gameSessions = new Map();
const triviaQuestions = [
  {q:"Which planet is known as the Red Planet?",a:["Mars","Venus","Jupiter","Mercury"],correct:0},
  {q:"How many players are on the field for one football/soccer team?",a:["9","10","11","12"],correct:2},
  {q:"What does CPU stand for?",a:["Central Processing Unit","Computer Personal Unit","Core Program Utility","Central Power Utility"],correct:0},
  {q:"Which game popularized the Creeper?",a:["Terraria","Minecraft","Roblox","Fortnite"],correct:1},
  {q:"Which company develops Discord?",a:["Valve","Discord Inc.","Epic Games","Microsoft"],correct:1},
  {q:"What is 9 × 8?",a:["64","70","72","81"],correct:2},
  {q:"Which file extension is commonly used for JavaScript?",a:[".java",".js",".py",".cpp"],correct:1},
  {q:"Which ocean is the largest?",a:["Atlantic","Indian","Pacific","Arctic"],correct:2}
];

function emb(title,description,color=0xff5a36){
  return new EmbedBuilder().setTitle(title).setDescription(description).setColor(color).setTimestamp();
}
function memberVoice(interaction){
  return interaction.member?.voice?.channel;
}
function getOrCreatePlayer(guildId){
  if(!players.has(guildId)){
    const player=createAudioPlayer({behaviors:{noSubscriber:NoSubscriberBehavior.Pause}});
    const state={player,queue:[],current:null,subscription:null};

    player.on("error",err=>{
      console.error(`MUSIC PLAYER ERROR [${guildId}]:`,err);
      if(state.current?.ff){
        try{state.current.ff.kill("SIGKILL");}catch{}
      }
      state.current=null;
      setTimeout(()=>playNextQueued(guildId).catch(()=>{}),250);
    });

    player.on(AudioPlayerStatus.Idle,()=>{
      if(state.current?.ff){
        try{state.current.ff.kill("SIGKILL");}catch{}
      }
      state.current=null;
      setTimeout(()=>playNextQueued(guildId).catch(()=>{}),250);
    });

    players.set(guildId,state);
  }
  return players.get(guildId);
}

function spawnAudioResource(url,title){
  if(!ffmpegPath) throw new Error("FFmpeg is unavailable on this host.");

  const ff=spawn(ffmpegPath,[
    "-hide_banner","-loglevel","warning",
    "-reconnect","1","-reconnect_streamed","1","-reconnect_delay_max","5",
    "-i",url,
    "-vn",
    "-f","s16le","-ar","48000","-ac","2","pipe:1"
  ],{stdio:["ignore","pipe","pipe"]});

  ff.on("error",err=>console.error("FFMPEG SPAWN ERROR:",err));
  ff.stderr?.on("data",buf=>{
    const msg=String(buf).trim();
    if(msg) console.warn("FFMPEG:",msg.slice(0,500));
  });

  const resource=createAudioResource(ff.stdout,{
    inputType:StreamType.Raw,
    metadata:{title,url}
  });

  return {ff,resource};
}

async function startTrack(guild,track){
  const state=getOrCreatePlayer(guild.id);
  const connection=getVoiceConnection(guild.id);

  if(!connection) throw new Error("HUB is not connected to a voice channel.");
  if(connection.state.status!==VoiceConnectionStatus.Ready){
    await entersState(connection,VoiceConnectionStatus.Ready,15_000);
  }

  if(state.current?.ff){
    try{state.current.ff.kill("SIGKILL");}catch{}
  }

  const {ff,resource}=spawnAudioResource(track.url,track.title);
  state.current={...track,ff};

  state.subscription=connection.subscribe(state.player);
  if(!state.subscription) throw new Error("Audio player could not subscribe to the voice connection.");

  state.player.play(resource);

  try{
    await entersState(state.player,AudioPlayerStatus.Playing,10_000);
  }catch{
    try{ff.kill("SIGKILL");}catch{}
    state.current=null;
    throw new Error("Discord accepted the voice connection, but audio never reached Playing state.");
  }

  return state.current;
}

async function playNextQueued(guildId){
  const state=players.get(guildId);
  if(!state || state.current || !state.queue.length) return;
  const guild=client.guilds.cache.get(guildId);
  if(!guild) return;
  const next=state.queue.shift();
  try{
    await startTrack(guild,next);
  }catch(e){
    console.error("QUEUE TRACK ERROR:",e.message);
    state.current=null;
    if(state.queue.length) setTimeout(()=>playNextQueued(guildId),300);
  }
}

async function queueTrack(guild,track){
  const state=getOrCreatePlayer(guild.id);
  if(state.current || state.player.state.status===AudioPlayerStatus.Playing || state.player.state.status===AudioPlayerStatus.Paused){
    state.queue.push(track);
    return {queued:true,position:state.queue.length,track};
  }
  await startTrack(guild,track);
  return {queued:false,position:0,track};
}

async function playUrlInGuild(guild,url,title="Audio"){
  return queueTrack(guild,{url,title});
}

async function playVoiceTest(interaction){
  await connectToMemberVoice(interaction);
  const state=getOrCreatePlayer(interaction.guild.id);
  if(!ffmpegPath) throw new Error("FFmpeg binary is unavailable.");

  const ff=spawn(ffmpegPath,[
    "-hide_banner","-loglevel","error",
    "-f","lavfi",
    "-i","sine=frequency=660:duration=2",
    "-f","s16le","-ar","48000","-ac","2","pipe:1"
  ],{stdio:["ignore","pipe","pipe"]});

  const resource=createAudioResource(ff.stdout,{inputType:StreamType.Raw});
  state.current={title:"Voice Test Tone",url:"local://voice-test",ff};

  const conn=getVoiceConnection(interaction.guild.id);
  state.subscription=conn.subscribe(state.player);
  state.player.play(resource);

  await entersState(state.player,AudioPlayerStatus.Playing,10_000);
  return true;
}

function random(arr){return arr[Math.floor(Math.random()*arr.length)];}

const GAME_ROLES = [
  ["Minecraft","⛏️"],
  ["CS2","🔫"],
  ["Valorant","🎯"],
  ["Fortnite","🪂"],
  ["Rocket League","🚗"],
  ["GTA V","🚓"],
  ["Roblox","🧱"],
  ["Call of Duty","💥"],
  ["Overwatch 2","🛡️"],
  ["League of Legends","⚔️"]
];

const SHOP_PRESETS = [
  {name:"VIP",price:2500,emoji:"💎",description:"Exclusive VIP color and status role"},
  {name:"Legend",price:5000,emoji:"👑",description:"Premium cosmetic community role"},
  {name:"Rich",price:7500,emoji:"💰",description:"Show off your economy progress"},
  {name:"OG",price:10000,emoji:"🔥",description:"Rare prestige role for active members"}
];

async function ensurePresetShopRoles(guild){
  for(const item of SHOP_PRESETS){
    let role=guild.roles.cache.find(r=>r.name===item.name);
    if(!role) role=await guild.roles.create({name:item.name,reason:"NovaCore interactive shop preset"});
    db.prepare(`INSERT OR IGNORE INTO shop_roles(guild_id,role_id,price) VALUES (?,?,?)`).run(guild.id,role.id,item.price);
  }
}

function shopEmbed(guild){
  const rows=db.prepare(`SELECT * FROM shop_roles WHERE guild_id=? ORDER BY price`).all(guild.id);
  const lines=rows.map((r,n)=>{
    const role=guild.roles.cache.get(r.role_id);
    return `${n+1}. ${role?role.toString():`Role ${r.role_id}`} — **${r.price.toLocaleString()} coins**`;
  });
  return emb("🛍️ NOVAHUB INTERACTIVE SHOP",
`${lines.join("\n")||"No shop roles configured yet."}

**How it works**
• Use the menu below to choose an item
• HUB checks your balance
• If you have enough coins, the role is added instantly
• Purchased roles do not change your moderation permissions

Earn coins with \`/daily\`, \`/fish\`, games and future events.`,0xF39C12);
}

async function postInteractiveShop(channel,guild){
  await ensurePresetShopRoles(guild);
  const rows=db.prepare(`SELECT * FROM shop_roles WHERE guild_id=? ORDER BY price LIMIT 25`).all(guild.id);
  const opts=rows.map(r=>{
    const role=guild.roles.cache.get(r.role_id);
    return {
      label:(role?.name||"Role").slice(0,100),
      value:r.role_id,
      description:`Buy for ${r.price} coins`.slice(0,100),
      emoji:"🛒"
    };
  });
  const select=new StringSelectMenuBuilder()
    .setCustomId("interactive_shop")
    .setPlaceholder("🛍️ Choose an item to buy")
    .addOptions(opts);
  const buttons=new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("shop_balance").setLabel("My Balance").setEmoji("💰").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("shop_refresh").setLabel("Refresh Shop").setEmoji("🔄").setStyle(ButtonStyle.Secondary)
  );
  const msg=await channel.send({embeds:[shopEmbed(guild)],components:[new ActionRowBuilder().addComponents(select),buttons]});
  setConfig(guild.id,"shop_channel",channel.id);
  db.prepare(`INSERT OR REPLACE INTO persistent_messages(guild_id,kind,channel_id,message_id) VALUES (?,?,?,?)`)
    .run(guild.id,"shop",channel.id,msg.id);
  return msg;
}

function rulesEmbed(guild){
  return emb(`📜 ${guild.name} • SERVER RULES`,
`**1. Be respectful**
No harassment, hate, bullying or unnecessary drama.

**2. No spam**
Avoid message spam, excessive mentions and disruptive behaviour.

**3. Use the correct channels**
Music in music areas, LFG in the LFG Hub, support via tickets.

**4. No scams or malicious links**
Do not post phishing, malware or fraudulent content.

**5. Follow Discord's rules**
Discord Terms and Community Guidelines always apply.

**6. Staff decisions**
If you disagree with moderation, open a ticket instead of arguing in public.

Use \`/help\` to discover HUB's features.`,0x5865F2);
}

function serverPanelEmbed(guild){
  return emb(`🌐 ${guild.name} • HUB`,
`Welcome to the server command center.

🎮 **Game Roles** — choose the games you play
🎵 **Music** — commands and player controls
🔎 **LFG Hub** — find teammates
🏆 **Leaderboard** — live XP ranking
🛍️ **Shop** — spend coins on cosmetic roles
🎫 **Support** — private help tickets
💡 **Suggestions** — propose server improvements
⭐ **Starboard** — community-highlighted messages

Type \`/help\` at any time for the complete bot menu.`,0x2F80ED);
}


async function ensureVerifiedRole(guild){
  let role=guild.roles.cache.find(r=>r.name==="Verified");
  if(!role) role=await guild.roles.create({name:"Verified",reason:"NovaCore verification setup"});
  return role;
}

async function postVerifyPanel(channel,guild){
  const role=await ensureVerifiedRole(guild);
  setConfig(guild.id,"verified_role",role.id);
  const row=new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("verify_me").setLabel("Verify").setEmoji("✅").setStyle(ButtonStyle.Success)
  );
  return channel.send({
    embeds:[emb("✅ SERVER VERIFICATION",
`Press **Verify** below to unlock the community.

HUB will automatically give you the ${role} role.

If verification fails, open a support ticket.`,0x57F287)],
    components:[row]
  });
}

async function createTempVoiceSystem(guild){
  let category=guild.channels.cache.find(c=>c.type===ChannelType.GuildCategory && c.name==="TEMP VOICE");
  if(!category) category=await guild.channels.create({name:"TEMP VOICE",type:ChannelType.GuildCategory});
  let lobby=guild.channels.cache.find(c=>c.type===ChannelType.GuildVoice && c.name==="➕ Join to Create");
  if(!lobby) lobby=await guild.channels.create({name:"➕ Join to Create",type:ChannelType.GuildVoice,parent:category.id});
  db.prepare(`INSERT OR REPLACE INTO temp_voice(guild_id,lobby_channel_id,category_id) VALUES (?,?,?)`).run(guild.id,lobby.id,category.id);
  return lobby;
}

async function updateServerCounters(guild){
  let row=db.prepare(`SELECT * FROM server_counters WHERE guild_id=?`).get(guild.id);
  if(!row) return;
  const voiceCount=guild.members.cache.filter(m=>m.voice?.channelId).size;
  const onlineCount=guild.members.cache.filter(m=>m.presence?.status && m.presence.status!=="offline").size;
  const pairs=[
    [row.members_channel_id,`👥 Members: ${guild.memberCount}`],
    [row.online_channel_id,`🟢 Online: ${onlineCount}`],
    [row.voice_channel_id,`🔊 In Voice: ${voiceCount}`]
  ];
  for(const [id,name] of pairs){
    if(!id) continue;
    const ch=await guild.channels.fetch(id).catch(()=>null);
    if(ch && ch.name!==name) await ch.setName(name).catch(()=>{});
  }
}

async function createServerCounters(guild){
  let category=guild.channels.cache.find(c=>c.type===ChannelType.GuildCategory && c.name==="SERVER STATS");
  if(!category) category=await guild.channels.create({name:"SERVER STATS",type:ChannelType.GuildCategory});
  const mk=async name=>guild.channels.create({
    name,type:ChannelType.GuildVoice,parent:category.id,
    permissionOverwrites:[{id:guild.roles.everyone.id,deny:[PermissionFlagsBits.Connect]}]
  });
  let members=await mk(`👥 Members: ${guild.memberCount}`);
  let online=await mk(`🟢 Online: 0`);
  let voice=await mk(`🔊 In Voice: 0`);
  db.prepare(`INSERT OR REPLACE INTO server_counters(guild_id,members_channel_id,online_channel_id,voice_channel_id) VALUES (?,?,?,?)`)
    .run(guild.id,members.id,online.id,voice.id);
  await updateServerCounters(guild);
  return {members,online,voice};
}

async function postTicketPanel(channel){
  return channel.send(proTicketPanel());
}

function ticketControlRow(){
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket_claim").setLabel("Claim").setEmoji("🙋").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket_transcript").setLabel("Transcript").setEmoji("📄").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket_close_btn").setLabel("Close").setEmoji("🔒").setStyle(ButtonStyle.Danger)
  );
}

async function makeTranscript(channel){
  const msgs=await channel.messages.fetch({limit:100});
  const ordered=[...msgs.values()].sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
  const text=ordered.map(m=>`[${new Date(m.createdTimestamp).toISOString()}] ${m.author?.tag||"Unknown"}: ${m.cleanContent||"[embed/attachment]"}`).join("\n");
  return Buffer.from(text||"No messages.","utf8");
}

async function birthdayCheck(guild){
  const now=new Date();
  const dd=String(now.getDate()).padStart(2,"0");
  const mm=String(now.getMonth()+1).padStart(2,"0");
  const key=`${dd}-${mm}`;
  const rows=db.prepare(`SELECT * FROM users WHERE guild_id=? AND birthday=?`).all(guild.id,key);
  if(!rows.length) return 0;
  const chId=getConfig(guild.id,"birthday_channel") || getConfig(guild.id,"welcome_channel");
  if(!chId) return 0;
  const ch=await guild.channels.fetch(chId).catch(()=>null);
  if(!ch?.isTextBased()) return 0;
  for(const r of rows) await ch.send(`🎂🎉 Happy Birthday <@${r.user_id}>! We hope you have an amazing day!`);
  return rows.length;
}


function guideEmbed(title,description,color=0xff5a36){
  return emb(title,description,color);
}

function mainCommandPanel(){
  const music = new ButtonBuilder().setCustomId("guide_music").setLabel("Music").setEmoji("🎵").setStyle(ButtonStyle.Primary);
  const games = new ButtonBuilder().setCustomId("guide_games").setLabel("Gaming").setEmoji("🎮").setStyle(ButtonStyle.Secondary);
  const economy = new ButtonBuilder().setCustomId("guide_economy").setLabel("Levels & Coins").setEmoji("🏆").setStyle(ButtonStyle.Secondary);
  const support = new ButtonBuilder().setCustomId("guide_support").setLabel("Support").setEmoji("🎫").setStyle(ButtonStyle.Secondary);
  return new ActionRowBuilder().addComponents(music,games,economy,support);
}


function musicControlRows(){
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("music_pause_btn").setLabel("Pause").setEmoji("⏸️").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("music_resume_btn").setLabel("Resume").setEmoji("▶️").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("music_skip_btn").setLabel("Skip").setEmoji("⏭️").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("music_stop_btn").setLabel("Stop").setEmoji("⏹️").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("music_leave_btn").setLabel("Leave").setEmoji("👋").setStyle(ButtonStyle.Secondary)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("music_now_btn").setLabel("Now Playing").setEmoji("🎵").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("music_queue_btn").setLabel("Queue").setEmoji("📜").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("music_help_btn").setLabel("Music Help").setEmoji("❓").setStyle(ButtonStyle.Secondary)
    )
  ];
}

function levelPanel(){
  return {
    embeds:[guideEmbed("🏆 LEVELS • XP • COINS",
`Be active in NovaHub to earn **XP**, levels and coins.

Use the buttons below to quickly check your progress.

Commands also available:
\`/rank\` • \`/profile\` • \`/leaderboard\` • \`/balance\` • \`/daily\` • \`/shop show\`

Level-up announcements are sent into this channel once \`/setup levelup\` has been used here.`,0xF1C40F)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("level_rank_btn").setLabel("My Rank").setEmoji("📈").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("level_profile_btn").setLabel("My Profile").setEmoji("👤").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("level_balance_btn").setLabel("Balance").setEmoji("💰").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("level_daily_btn").setLabel("Daily Reward").setEmoji("🎁").setStyle(ButtonStyle.Success)
    )]
  };
}

function mediaPanel(){
  return {
    embeds:[guideEmbed("📸 MEDIA • CLIPS • CREATIONS",
`Share clips, screenshots, setups and community media through HUB.

### Safe submission flow
Use \`/send in\` and choose the target channel.
Your submission goes to the staff review log first.

Staff then gets:
✅ **Approve**
❌ **Deny**

Only approved posts are published.`,0x3498DB)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("media_submit_help_btn").setLabel("How to Submit").setEmoji("📤").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("media_youtube_help_btn").setLabel("YouTube").setEmoji("📺").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("media_watch_help_btn").setLabel("Watchparty").setEmoji("🍿").setStyle(ButtonStyle.Secondary)
    )]
  };
}

function helpPanel(){
  return {
    embeds:[guideEmbed("❓ NOVAHUB HELP",
`Need help with the server or HUB?

Use the buttons below.

🎫 **Open Support** — private staff help
🤖 **Bot Commands** — command categories
🎮 **LFG Help** — finding teammates
🎵 **Music Help** — music controls`,0x5865F2)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("ticket_type:support").setLabel("Open Support").setEmoji("🎫").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("guide_support").setLabel("Bot Commands").setEmoji("🤖").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("guide_games").setLabel("LFG Help").setEmoji("🎮").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("guide_music").setLabel("Music Help").setEmoji("🎵").setStyle(ButtonStyle.Secondary)
    )]
  };
}

function watchpartyPanel(){
  return {
    embeds:[guideEmbed("🍿 WATCHPARTY",
`Create a community watchparty using your own permitted media or a legal external link.

Use \`/watchparty start\` with a title and optional file/link.
HUB can also create a temporary voice room.

HUB does not provide copyrighted movies itself.`,0xE91E63)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("watch_help_btn").setLabel("How to Start").setEmoji("🍿").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("guide_music").setLabel("Voice / Music Help").setEmoji("🔊").setStyle(ButtonStyle.Secondary)
    )]
  };
}

function streamGuidePanel(){
  return {
    embeds:[emb("📺 YOUTUBE • STREAMS • LIVE",
`Share public YouTube, Twitch, Kick or other stream links.

Use:
\`/stream post\`

For YouTube:
\`/youtube video query:<direct YouTube URL>\`

HUB can display public information for direct YouTube links.`,0xE74C3C)],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("stream_help_btn").setLabel("How to Post").setEmoji("🔴").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("media_submit_help_btn").setLabel("Send for Approval").setEmoji("📤").setStyle(ButtonStyle.Secondary)
    )]
  };
}

function commandCenterPanel(){
  return {
    embeds:[emb("🤖 HUB COMMAND CENTER",
`Use the buttons to browse NovaHub systems.

You can still type \`/help\` at any time.`,0x5865F2)],
    components:[mainCommandPanel()]
  };
}

function supportPanel(type="support"){
  const isPartner=type==="partnership";
  return {
    embed: emb(isPartner?"🤝 PARTNERSHIP APPLICATION":"🎫 SUPPORT CENTER",
      isPartner
      ? `Want to partner with **NovaHub**?

Press **Open Partnership Ticket** below.

Please be ready to tell us:
• your server/community name
• member count
• what your community is about
• what kind of partnership you want
• invite/contact information

A private channel will be created for you and the team.`
      : `Need help?

Press **Open Support Ticket** below and HUB will create a private channel.

Use tickets for:
• member/report issues
• bot problems
• server questions
• appeals
• private staff support`,
      isPartner?0xF1C40F:0xE67E22),
    row: new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(isPartner?"partnership_ticket_create":"ticket_create")
        .setLabel(isPartner?"Open Partnership Ticket":"Open Support Ticket")
        .setEmoji(isPartner?"🤝":"🎫")
        .setStyle(isPartner?ButtonStyle.Success:ButtonStyle.Primary)
    )
  };
}

async function postSmartChannelGuide(channel){
  const name=channel.name.toLowerCase();
  if(name.includes("musik") || name.includes("music")){
    return channel.send({embeds:[guideEmbed("🎵 MUSIC • HOW TO USE HUB",
`Join a voice channel first, then use:

\`/play <song>\` — play music
\`/playing\` — current track
\`/queue\` — queue
\`/skip\` — next track
\`/pause\` / \`/resume\`
\`/shuffle\`
\`/stop\`
\`/leave\`

**Auto-Join:** HUB joins the voice channel you are currently in when you use `/play`.\n\n**Goal for the final music engine:** simply type
\`/play The Weeknd Blinding Lights\`

HUB automatically joins the voice channel you are currently in.` ,0x9B59B6)],components:[mainCommandPanel()]});
  }
  if(name.includes("ticket")){
    return channel.send(proTicketPanel());
  }
  if(name.includes("partnerschaft") || name.includes("partner")){
    const p=supportPanel("partnership");
    return channel.send({embeds:[p.embed],components:[p.row]});
  }
  if(name.includes("level")){
    return channel.send(levelPanel());
  }
  if(name.includes("gaming") || name.includes("mitspieler") || name.includes("lfg")){
    return channel.send({embeds:[guideEmbed("🎮 GAMING & LFG",
`Find teammates with:
\`/lfg game:<game> details:<text>\`

Or use the interactive **LFG Hub**.

Game roles can be selected with the role panel so HUB can ping the right players.` ,0x2ECC71)],components:[mainCommandPanel()]});
  }
  if(name.includes("willkommen") || name.includes("welcome")){
    return channel.send({embeds:[guideEmbed("👋 WELCOME TO NOVAHUB",
`Choose your game roles, read the rules and type \`/help\` to discover HUB.

Useful first commands:
\`/profile\`
\`/daily\`
\`/rank\`
\`/help\`` ,0x57F287)],components:[mainCommandPanel()]});
  }
  if(name.includes("bot") || name.includes("befehl") || name.includes("commands")){
    return channel.send(commandCenterPanel());
  }
  return channel.send({embeds:[guideEmbed(`ℹ️ #${channel.name} • HUB GUIDE`,
`Use \`/help\` to see all HUB commands.

This channel can also get a specialized panel with one of the \`/setup ...\` commands.` ,0x95A5A6)],components:[mainCommandPanel()]});
}

async function createTypedTicket(interaction,type="support",summary=""){
  const guild=interaction.guild;
  const prefix=type==="partnership"?"partner":"ticket";
  const existing=db.prepare(`SELECT * FROM tickets WHERE guild_id=? AND user_id=? AND status='open'`).get(guild.id,interaction.user.id);
  if(existing) return {existing};
  const ticketCategory=guild.channels.cache.find(c=>
    c.type===ChannelType.GuildCategory &&
    (c.name.toLowerCase().includes("offene tickets") || c.name.toLowerCase().includes("tickets"))
  );
  const staffRoles=[...guild.roles.cache.values()].filter(r=>{
    const n=r.name.toLowerCase();
    return ["owner","admin","moderator","support"].some(x=>n.includes(x));
  }).slice(0,6);
  const overwrites=[
    {id:guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},
    {id:interaction.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},
    ...staffRoles.map(r=>({id:r.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}))
  ];
  const ch=await guild.channels.create({
    name:`${prefix}-${interaction.user.username}`.slice(0,90),
    type:ChannelType.GuildText,
    parent:ticketCategory?.id,
    permissionOverwrites:overwrites
  });
  db.prepare(`INSERT INTO tickets(guild_id,channel_id,user_id,created_at) VALUES (?,?,?,?)`)
    .run(guild.id,ch.id,interaction.user.id,Date.now());
  await ch.send({
    content:`${interaction.user}`,
    embeds:[emb(type==="partnership"?"🤝 Partnership Application":"🎫 Support Ticket",
      `${interaction.user}, your ${type==="partnership"?"partnership application":"ticket"} is open.

${summary||"Please describe what you need help with."}

Staff can use the buttons below.`)],
    components:[ticketControlRow()]
  });
  return {channel:ch};
}


async function postLfgHub(channel){
  const games=["Minecraft","CS2","Valorant","Fortnite","Rocket League","GTA V","Roblox","Call of Duty","Overwatch 2","League of Legends"];
  const menu=new StringSelectMenuBuilder()
    .setCustomId("lfg_game")
    .setPlaceholder("Choose a game and create a party")
    .addOptions(games.map(g=>({label:g,value:g,emoji:"🎮"})));
  await channel.send({
    embeds:[emb("🎮 NOVAHUB LFG",
`Choose your game below.

HUB will:
• create a private party voice channel
• move the host into it if already in voice
• post Join / Leave / Close buttons
• give joining members access automatically`,0x2ECC71)],
    components:[new ActionRowBuilder().addComponents(menu)]
  });
}

async function createLfgParty(guild,owner,game,details="Looking for players",slots=5,textChannel=null){
  let category=guild.channels.cache.find(c=>c.type===ChannelType.GuildCategory && c.name==="LFG PARTIES");
  if(!category){
    category=await guild.channels.create({name:"LFG PARTIES",type:ChannelType.GuildCategory});
  }

  const voice=await guild.channels.create({
    name:`🎮 ${game} • ${owner.user.username}`.slice(0,90),
    type:ChannelType.GuildVoice,
    parent:category.id,
    userLimit:slots,
    permissionOverwrites:[
      {id:guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.Connect]},
      {id:owner.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.Connect,PermissionFlagsBits.Speak]}
    ]
  });

  const result=db.prepare(`INSERT INTO lfg_parties(guild_id,owner_id,game,details,slots,voice_channel_id,message_channel_id,status,created_at)
    VALUES (?,?,?,?,?,?,?,'open',?)`).run(
      guild.id,owner.id,game,details,slots,voice.id,textChannel?.id||null,Date.now()
    );

  const partyId=result.lastInsertRowid;
  db.prepare(`INSERT OR IGNORE INTO lfg_party_members(party_id,user_id) VALUES (?,?)`).run(partyId,owner.id);

  if(owner.voice?.channelId){
    await owner.voice.setChannel(voice).catch(()=>{});
  }

  return {id:partyId,voice};
}

function lfgPartyRow(partyId,ownerId,game){
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`lfg_join2:${partyId}`).setLabel("Join Party").setEmoji("✅").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`lfg_leave2:${partyId}`).setLabel("Leave").setEmoji("↩️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`lfg_close2:${partyId}:${ownerId}`).setLabel("Close Party").setEmoji("🔒").setStyle(ButtonStyle.Danger)
  );
}

async function closeLfgParty(guild,partyId){
  const party=db.prepare(`SELECT * FROM lfg_parties WHERE id=? AND guild_id=?`).get(partyId,guild.id);
  if(!party) return false;

  db.prepare(`UPDATE lfg_parties SET status='closed' WHERE id=?`).run(partyId);

  const vc=party.voice_channel_id
    ? await guild.channels.fetch(party.voice_channel_id).catch(()=>null)
    : null;

  if(vc) await vc.delete().catch(()=>{});
  return true;
}



function gamesPanel(){
  return {
    embeds:[
      new EmbedBuilder()
        .setTitle("🎮 NOVAHUB ARCADE")
        .setDescription(
`Play quick games directly with HUB.

**🪨 Rock Paper Scissors**
Challenge HUB and try to win coins.

**🔢 Guess the Number**
Guess a secret number from 1–20.

**🧠 Trivia**
Answer a random knowledge/gaming question.

**🎰 Slots**
Risk a few NovaCoins for a possible payout.

**🪙 Coinflip**
Heads or tails — simple and fast.`)
        .setColor(0x5865F2)
        .setFooter({text:"NovaCore • Community Games"})
        .setTimestamp()
    ],
    components:[
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("game_rps").setLabel("RPS").setEmoji("🪨").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("game_guess").setLabel("Guess").setEmoji("🔢").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("game_trivia").setLabel("Trivia").setEmoji("🧠").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("game_slots").setLabel("Slots").setEmoji("🎰").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("game_coinflip").setLabel("Coinflip").setEmoji("🪙").setStyle(ButtonStyle.Secondary)
      )
    ]
  };
}

function userGameKey(guildId,userId,type){
  return `${guildId}:${userId}:${type}`;
}

function rpsRow(){
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("rps_rock").setLabel("Rock").setEmoji("🪨").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("rps_paper").setLabel("Paper").setEmoji("📄").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("rps_scissors").setLabel("Scissors").setEmoji("✂️").setStyle(ButtonStyle.Secondary)
  );
}

function triviaRow(questionId,q){
  return new ActionRowBuilder().addComponents(
    ...q.a.map((label,n)=>new ButtonBuilder()
      .setCustomId(`trivia_${questionId}_${n}`)
      .setLabel(label.slice(0,80))
      .setStyle(ButtonStyle.Secondary))
  );
}

function botInfoEmbed(client){
  return new EmbedBuilder()
    .setTitle("🤖 NovaCore")
    .setDescription("A multi-purpose Discord community bot for moderation, levels, music, tickets, games and server automation.")
    .addFields(
      {name:"🌐 Servers",value:String(client.guilds.cache.size),inline:true},
      {name:"⚙️ Version",value:"v1.3.0 Public Beta",inline:true},
      {name:"🎮 Systems",value:"Moderation • Levels • Music • Tickets • Games • Economy",inline:false}
    )
    .setColor(0x5865F2)
    .setFooter({text:"NovaCore • Public Beta Foundation"})
    .setTimestamp();
}

const SETUP_TYPES = [
  ["auto","✨ Auto-detect Channel"],
  ["announcements","📢 Announcements"],
  ["welcome","👋 Welcome"],
  ["rules","📜 Rules"],
  ["leaderboard","🏆 Leaderboard"],
  ["roles","🎭 Roles"],
  ["lounge","💬 Lounge"],
  ["media","📸 Media"],
  ["memes","😂 Memes"],
  ["botcommands","🤖 Bot Commands"],
  ["levelup","📈 Level Up"],
  ["qotd","❓ Question of the Day"],
  ["quiz","🧠 Quiz"],
  ["suggestions","💡 Suggestions"],
  ["gaming","🎮 Gaming Chat"],
  ["games","🎮 Games / Arcade"],
  ["lfg","🔎 Looking for Group"],
  ["clips","🎬 Clips"],
  ["setups","🖥️ Setups"],
  ["music","🎵 Music"],
  ["movies","🍿 Movies & Series"],
  ["streams","📺 YouTube & Streams"],
  ["gamingnews","📰 Gaming News"],
  ["tickets","🎫 Tickets"],
  ["help","❓ Help"],
  ["partnerships","🤝 Partnerships"],
  ["teamchat","💬 Team Chat"],
  ["tasks","📋 Team Tasks"],
  ["modlogs","🛡️ Moderation Logs"],
  ["ticketlogs","🎫 Ticket Logs"],
  ["securitylogs","🔐 Security Logs"],
  ["botstatus","🤖 Bot Status"],
  ["leadership","🔒 Leadership"],
  ["teamlounge","🔊 Team Lounge"],
  ["verification","✅ Verification"],
  ["birthday","🎂 Birthday"],
  ["counting","🔢 Counting"],
  ["starboard","⭐ Starboard"],
  ["shop","🛒 Shop"],
  ["tempvoice","🔊 Temp Voice"],
  ["servercounters","📊 Server Counters"],
  ["goodbye","👋 Goodbye"],
  ["mediareview","🧾 Media Review"]
];

const SETUP_ALIASES = new Map([
  ["ankündigungen","announcements"],["ankuendigungen","announcements"],
  ["willkommen","welcome"],["regeln","rules"],["rangliste","leaderboard"],
  ["rollen","roles"],["bot-befehle","botcommands"],["botbefehle","botcommands"],
  ["frage-des-tages","qotd"],["frage","qotd"],["vorschläge","suggestions"],["vorschlaege","suggestions"],
  ["gaming-chat","gaming"],["mitspieler-suche","lfg"],["mitspielersuche","lfg"],
  ["filme-und-serien","movies"],["youtube-und-streams","streams"],
  ["gaming-news","gamingnews"],["hilfe","help"],["partnerschaften","partnerships"],
  ["team-chat","teamchat"],["team-aufgaben","tasks"],["moderationslogs","modlogs"],
  ["ticket-logs","ticketlogs"],["sicherheitslogs","securitylogs"],["bot-status","botstatus"],
  ["leitung","leadership"],["team-lounge","teamlounge"],["level-up","levelup"]
]);


function cleanChannelName(name=""){
  return name
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^\p{L}\p{N}]+/gu,"-")
    .replace(/^-+|-+$/g,"");
}

function detectSetupType(channel){
  const n=cleanChannelName(channel?.name||"");
  const exact={
    "ankundigungen":"announcements","ankuendigungen":"announcements","announcements":"announcements",
    "willkommen":"welcome","welcome":"welcome",
    "regeln":"rules","rules":"rules",
    "rangliste":"leaderboard","leaderboard":"leaderboard",
    "rollen":"roles","roles":"roles",
    "lounge":"lounge",
    "medien":"media","media":"media",
    "memes":"memes",
    "bot-befehle":"botcommands","botcommands":"botcommands","commands":"botcommands",
    "level-up":"levelup","levelup":"levelup",
    "frage-des-tages":"qotd","qotd":"qotd",
    "quiz":"quiz",
    "vorschlage":"suggestions","vorschlaege":"suggestions","suggestions":"suggestions",
    "gaming-chat":"gaming","gaming":"gaming",
    "games":"games","arcade":"games","spiele":"games",
    "mitspieler-suche":"lfg","lfg":"lfg",
    "clips":"clips",
    "setups":"setups",
    "musik-steuerung":"music","music":"music",
    "filme-und-serien":"movies","movies":"movies",
    "youtube-und-streams":"streams","streams":"streams",
    "gaming-news":"gamingnews",
    "ticket-erstellen":"tickets","tickets":"tickets",
    "hilfe":"help","help":"help",
    "partnerschaften":"partnerships","partnerships":"partnerships",
    "team-chat":"teamchat","teamchat":"teamchat",
    "team-aufgaben":"tasks","tasks":"tasks",
    "moderationslogs":"modlogs","modlogs":"modlogs",
    "ticket-logs":"ticketlogs","ticketlogs":"ticketlogs",
    "sicherheitslogs":"securitylogs","securitylogs":"securitylogs",
    "bot-status":"botstatus","botstatus":"botstatus",
    "leitung":"leadership","leadership":"leadership",
    "team-lounge":"teamlounge","teamlounge":"teamlounge",
    "verifizierung":"verification","verification":"verification",
    "geburtstage":"birthday","birthday":"birthday",
    "counting":"counting","zahlen":"counting",
    "starboard":"starboard",
    "shop":"shop",
    "media-review":"mediareview","medien-review":"mediareview"
  };
  return exact[n] || null;
}


function ensureAutoPilotRow(guildId){
  db.prepare(`
    INSERT OR IGNORE INTO guild_autopilot(guild_id,mode,initialized,created_at)
    VALUES (?,?,0,?)
  `).run(guildId,"automatic",Date.now());
  return db.prepare(`SELECT * FROM guild_autopilot WHERE guild_id=?`).get(guildId);
}

function setAutoPilotMode(guildId,mode){
  ensureAutoPilotRow(guildId);
  db.prepare(`UPDATE guild_autopilot SET mode=? WHERE guild_id=?`).run(mode,guildId);
}

function getAutoPilotMode(guildId){
  return ensureAutoPilotRow(guildId)?.mode || "automatic";
}

async function savePanelMessage(guildId,system,message){
  if(!message?.id || !message?.channelId) return;
  db.prepare(`
    INSERT INTO panel_registry(guild_id,system,channel_id,message_id,updated_at)
    VALUES (?,?,?,?,?)
    ON CONFLICT(guild_id,system)
    DO UPDATE SET channel_id=excluded.channel_id,message_id=excluded.message_id,updated_at=excluded.updated_at
  `).run(guildId,system,message.channelId,message.id,Date.now());
}

async function findTextChannelByType(guild,type){
  const channels=[...guild.channels.cache.values()]
    .filter(ch=>ch.isTextBased?.() && !ch.isThread?.());

  const direct=channels.find(ch=>detectSetupType(ch)===type);
  if(direct) return direct;

  const synonyms={
    welcome:["welcome","willkommen","joins","ankunft"],
    goodbye:["goodbye","leave","leaves","abschied"],
    levelup:["level-up","levelup","levels","level"],
    tickets:["ticket-erstellen","tickets","support"],
    help:["hilfe","help"],
    suggestions:["vorschlage","vorschlaege","suggestions"],
    music:["musik-steuerung","music","musik"],
    lfg:["mitspieler-suche","lfg","looking-for-group"],
    games:["games","arcade","spiele"],
    modlogs:["moderationslogs","mod-logs","logs"],
    ticketlogs:["ticket-logs","ticketlogs"],
    securitylogs:["sicherheitslogs","security-logs"],
    qotd:["frage-des-tages","qotd"],
    quiz:["quiz"],
    botstatus:["bot-status","status"]
  };

  const wanted=synonyms[type]||[];
  return channels.find(ch=>wanted.includes(cleanChannelName(ch.name))) || null;
}

async function safeSetupSystem(guild,type,channel){
  if(!channel?.isTextBased()) return {ok:false,reason:"no channel"};
  try{
    const msg=await runStableSetup(guild,type,channel);
    if(msg?.id) await savePanelMessage(guild.id,type,msg);
    return {ok:true,channel};
  }catch(e){
    console.error(`AUTOPILOT ${type} ERROR:`,e.message);
    return {ok:false,reason:e.message};
  }
}

async function runAutoPilot(guild,{repairOnly=false}={}){
  const row=ensureAutoPilotRow(guild.id);
  const mode=row.mode||"automatic";

  const report={configured:[],repaired:[],skipped:[],failed:[]};

  const systems=[
    "welcome","levelup","tickets","help","suggestions","music",
    "lfg","qotd","quiz","modlogs","ticketlogs","securitylogs","botstatus"
  ];

  for(const type of systems){
    const existingId=getConfig(guild.id,
      type==="tickets" ? "tickets_panel_channel" :
      type==="music" ? "music_channel" :
      type==="levelup" ? "levelup_channel" :
      type==="welcome" ? "welcome_channel" :
      type==="suggestions" ? "suggestions_channel" :
      type==="lfg" ? "lfg_channel" :
      type==="qotd" ? "qotd_channel" :
      type==="quiz" ? "quiz_channel" :
      type==="modlogs" ? "modlogs_channel" :
      type==="ticketlogs" ? "ticketlogs_channel" :
      type==="securitylogs" ? "securitylogs_channel" :
      type==="botstatus" ? "botstatus_channel" :
      `${type}_channel`
    );

    if(repairOnly && existingId){
      const channel=await guild.channels.fetch(existingId).catch(()=>null);
      if(channel?.isTextBased()){
        report.skipped.push(`${type}: already configured`);
        continue;
      }
    }

    let channel=existingId ? await guild.channels.fetch(existingId).catch(()=>null) : null;
    if(!channel) channel=await findTextChannelByType(guild,type);

    if(!channel){
      report.skipped.push(`${type}: no matching channel`);
      continue;
    }

    const result=await safeSetupSystem(guild,type,channel);
    if(result.ok){
      if(existingId) report.repaired.push(`${type} → #${channel.name}`);
      else report.configured.push(`${type} → #${channel.name}`);
    }else{
      report.failed.push(`${type}: ${result.reason}`);
    }
  }

  db.prepare(`
    UPDATE guild_autopilot
    SET initialized=1,last_health_check=?,last_panel_refresh=?
    WHERE guild_id=?
  `).run(Date.now(),Date.now(),guild.id);

  return report;
}

function autopilotStatusEmbed(guild){
  const row=ensureAutoPilotRow(guild.id);
  const fields=[
    ["Welcome",getConfig(guild.id,"welcome_channel")],
    ["Level Up",getConfig(guild.id,"levelup_channel")],
    ["Music",getConfig(guild.id,"music_channel")],
    ["Tickets",getConfig(guild.id,"tickets_panel_channel")],
    ["Suggestions",getConfig(guild.id,"suggestions_channel")],
    ["LFG",getConfig(guild.id,"lfg_channel")]
  ];

  const text=fields.map(([name,id])=>`${id?"✅":"⚪"} **${name}**${id?` — <#${id}>`:""}`).join("\n");

  return new EmbedBuilder()
    .setTitle("🤖 NOVACORE AUTOPILOT")
    .setDescription(
`**Mode:** ${row.mode}
**Initialized:** ${row.initialized?"Yes":"No"}

${text}

AutoPilot checks NovaCore configuration and repairs missing channel references automatically.`)
    .setColor(0x5865F2)
    .setFooter({text:"NovaCore • AutoPilot"})
    .setTimestamp();
}

function normalizeSetupType(value){
  if(!value) return null;
  const raw=value.toLowerCase().trim().replace(/\s+/g,"-");
  if(SETUP_TYPES.some(([id])=>id===raw)) return raw;
  return SETUP_ALIASES.get(raw) || null;
}

function setupListEmbed(){
  const lines=SETUP_TYPES.map(([id,label])=>`**${label}** — \`${id}\``).join("\n");
  return emb("⚙️ NOVAHUB SETUP TYPES",
`Use:
\`/setup type:<type>\`

Optional:
\`channel:#channel\`

Examples:
\`/setup type:welcome\`
\`/setup type:music channel:#musik-steuerung\`

${lines}`,0x5865F2);
}

function genericInfoPanel(title,description,buttons=[]){
  const e=new EmbedBuilder()
    .setTitle(title)
    .setDescription(description)
    .setColor(0x5865F2)
    .setFooter({text:"NovaHub • Community System"})
    .setTimestamp();
  const payload={embeds:[e]};
  if(buttons.length) payload.components=[new ActionRowBuilder().addComponents(...buttons)];
  return payload;
}

async function runStableSetup(guild,type,channel){
  if(!channel?.isTextBased()) throw new Error("Please select a text channel.");
  const ch=channel;

  if(type==="auto"){
    const detected=detectSetupType(ch);
    if(!detected) throw new Error(`Could not auto-detect a setup type for #${ch.name}.`);
    type=detected;
  }

  switch(type){
    case "announcements":
      setConfig(guild.id,"announcements_channel",ch.id);
      return ch.send(genericInfoPanel("📢 NOVAHUB ANNOUNCEMENTS",
        "Official NovaHub updates, events and important information will be posted here."));
    case "welcome":
      setConfig(guild.id,"welcome_channel",ch.id);
      await ch.send(welcomePanel(guild));
      return ch.send({content:"✅ **Automatic welcome messages are enabled in this channel.**"});
    case "goodbye":
      setConfig(guild.id,"goodbye_channel",ch.id);
      return ch.send(genericInfoPanel("👋 GOODBYE MESSAGES","Member leave messages will be posted here."));
    case "rules":
      return ch.send({embeds:[rulesEmbed(guild)]});
    case "leaderboard":
      setConfig(guild.id,"leaderboard_channel",ch.id);
      await postLiveLeaderboard(ch,guild);
      return ch.send(levelPanel());
    case "roles":
      setConfig(guild.id,"roles_channel",ch.id);
      return postRolesPanel(ch,guild);
    case "lounge":
      return ch.send(genericInfoPanel("💬 NOVA LOUNGE",
        "Main community chat. Talk, meet members and earn XP by being active.",
        [
          new ButtonBuilder().setCustomId("guide_economy").setLabel("Levels & Coins").setEmoji("🏆").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("guide_games").setLabel("Gaming").setEmoji("🎮").setStyle(ButtonStyle.Secondary)
        ]));
    case "media":
      return ch.send(mediaPanel());
    case "memes":
      return ch.send(genericInfoPanel("😂 MEMES",
        "Share community memes here. Keep them within the server rules.",
        [new ButtonBuilder().setCustomId("media_submit_help_btn").setLabel("Submit Media").setEmoji("📤").setStyle(ButtonStyle.Primary)]));
    case "botcommands":
      return ch.send(commandCenterPanel());
    case "levelup":
      setConfig(guild.id,"levelup_channel",ch.id);
      return ch.send(levelPanel());
    case "qotd":
      setConfig(guild.id,"qotd_channel",ch.id);
      return createQotdPost(ch);
    case "quiz":
      setConfig(guild.id,"quiz_channel",ch.id);
      return createQuizPost(ch);
    case "suggestions":
      setConfig(guild.id,"suggestions_channel",ch.id);
      return ch.send(suggestionPanel());
    case "games":
      setConfig(guild.id,"games_channel",ch.id);
      return ch.send(gamesPanel());
    case "gaming":
      return ch.send(genericInfoPanel("🎮 GAMING CHAT",
        "Talk about games and find people to play with.",
        [new ButtonBuilder().setCustomId("guide_games").setLabel("Gaming Commands").setEmoji("🎮").setStyle(ButtonStyle.Primary)]));
    case "lfg":
      setConfig(guild.id,"lfg_channel",ch.id);
      return postLfgHub(ch);
    case "clips":
      return ch.send(mediaPanel());
    case "setups":
      return ch.send(genericInfoPanel("🖥️ MEMBER SETUPS",
        "Share your gaming, PC, desk or streaming setup. Use `/send in` if staff approval is enabled.",
        [new ButtonBuilder().setCustomId("media_submit_help_btn").setLabel("Submit Setup").setEmoji("📤").setStyle(ButtonStyle.Primary)]));
    case "music":
      setConfig(guild.id,"music_channel",ch.id);
      return ch.send(musicPanel());
    case "movies":
      return ch.send(watchpartyPanel());
    case "streams":
      setConfig(guild.id,"streams_channel",ch.id);
      return ch.send(streamGuidePanel());
    case "gamingnews":
      setConfig(guild.id,"gaming_news_channel",ch.id);
      return ch.send(genericInfoPanel("📰 MAJOR GAMING NEWS",
        "HUB uses this channel for larger gaming stories and announcements. Use `/gaming-news check` to test it now."));
    case "tickets":
      setConfig(guild.id,"tickets_panel_channel",ch.id);
      return ch.send(proTicketPanel());
    case "help":
      return ch.send(helpPanel());
    case "partnerships": {
      const p=supportPanel("partnership");
      setConfig(guild.id,"partnerships_channel",ch.id);
      return ch.send({embeds:[p.embed],components:[p.row]});
    }
    case "teamchat":
      return ch.send(genericInfoPanel("💬 TEAM CHAT","Private staff communication and coordination."));
    case "tasks":
      setConfig(guild.id,"team_tasks_channel",ch.id);
      return ch.send(teamTaskPanel());
    case "modlogs":
      setConfig(guild.id,"modlogs_channel",ch.id);
      setConfig(guild.id,"logs_channel",ch.id);
      return ch.send(genericInfoPanel("🛡️ MODERATION LOGS","Moderation actions and staff events can be logged here."));
    case "ticketlogs":
      setConfig(guild.id,"ticketlogs_channel",ch.id);
      return ch.send(genericInfoPanel("🎫 TICKET LOGS","Ticket creates, closes and transcripts can be logged here."));
    case "securitylogs":
      setConfig(guild.id,"securitylogs_channel",ch.id);
      return ch.send(genericInfoPanel("🔐 SECURITY LOGS","Verification, blacklist and security events can be logged here."));
    case "botstatus":
      setConfig(guild.id,"botstatus_channel",ch.id);
      return ch.send(genericInfoPanel("🤖 HUB STATUS",
        `HUB is online as **${guild.members.me?.user?.tag || "NovaHub"}**.\nUse \`/ping\` for latency and \`/help\` for commands.`));
    case "leadership":
      return ch.send(genericInfoPanel("🔒 LEADERSHIP","Private leadership coordination channel."));
    case "teamlounge":
      return ch.send(genericInfoPanel("🔊 TEAM LOUNGE","Staff voice/lounge area. Use Discord voice channels for calls."));
    case "verification":
      setConfig(guild.id,"verification_channel",ch.id);
      return postVerifyPanel(ch,guild);
    case "birthday":
      setConfig(guild.id,"birthday_channel",ch.id);
      return ch.send(birthdayPanel());
    case "counting":
      setConfig(guild.id,"counting_channel",ch.id);
      db.prepare(`INSERT OR REPLACE INTO counting(guild_id,channel_id,current_number,last_user_id) VALUES (?,?,0,NULL)`).run(guild.id,ch.id);
      return ch.send(countingPanel());
    case "starboard":
      setConfig(guild.id,"starboard_channel",ch.id);
      return ch.send(starboardPanel());
    case "shop":
      setConfig(guild.id,"shop_channel",ch.id);
      return postInteractiveShop(ch,guild);
    case "tempvoice":
      return ch.send(genericInfoPanel("🔊 TEMP VOICE",
        "Use `/tempvoice setup` to create the Join-to-Create voice system."));
    case "servercounters":
      return ch.send(genericInfoPanel("📊 SERVER COUNTERS",
        "Use `/server-counters` to create live member/voice counters."));
    case "mediareview":
      setConfig(guild.id,"media_review_channel",ch.id);
      return ch.send(genericInfoPanel("🧾 MEDIA APPROVAL LOG",
        "Submissions from `/send in` arrive here with **Approve** and **Deny** buttons."));
    default:
      throw new Error(`Unknown setup type: ${type}`);
  }
}

async function setupSingleSystem(guild,kind,currentChannel){
  let ch=currentChannel;
  if(kind==="roles"){ await postRolesPanel(ch,guild); setConfig(guild.id,"roles_channel",ch.id); }
  else if(kind==="shop"){ await postInteractiveShop(ch,guild); }
  else if(kind==="leaderboard"){ await postLiveLeaderboard(ch,guild); setConfig(guild.id,"leaderboard_channel",ch.id); await ch.send(levelPanel()); }
  else if(kind==="lfg"){ await postLfgHub(ch); setConfig(guild.id,"lfg_channel",ch.id); }
  else if(kind==="welcome"){
    setConfig(guild.id,"welcome_channel",ch.id);
    await ch.send({
      embeds:[emb("👋 WELCOME SYSTEM ENABLED",
`Neue Mitglieder werden ab jetzt automatisch hier begrüßt.

Die Nachricht enthält:
• persönliche Begrüßung
• aktuelle Mitgliedsnummer
• Regeln
• Rollen
• Vorstellung
• Lounge
• Support`,0x57F287)]
    });
  }
  else if(kind==="goodbye"){
    setConfig(guild.id,"goodbye_channel",ch.id);
    await ch.send({embeds:[emb("👋 GOODBYE SYSTEM ENABLED","Leave messages will be posted in this channel.",0x95A5A6)]});
  }
  else if(kind==="suggestions"){
    setConfig(guild.id,"suggestions_channel",ch.id);
    await ch.send(suggestionPanel());
  }
  else if(kind==="starboard"){
    setConfig(guild.id,"starboard_channel",ch.id);
    await ch.send(starboardPanel());
  }
  else if(kind==="counting"){ setConfig(guild.id,"counting_channel",ch.id); db.prepare(`INSERT OR REPLACE INTO counting(guild_id,channel_id,current_number,last_user_id) VALUES (?,?,0,NULL)`).run(guild.id,ch.id); await ch.send(countingPanel()); }
  else if(kind==="logs"){ setConfig(guild.id,"logs_channel",ch.id); await ch.send({embeds:[emb("📋 SERVER LOGS",`HUB will use this channel for moderation and server activity logs as modules are enabled.`,0x95A5A6)]}); }
  else if(kind==="tickets"){
    await ch.send(proTicketPanel());
  }
  else if(kind==="rules"){ await ch.send({embeds:[rulesEmbed(guild)]}); }
  else if(kind==="verification"){ await postVerifyPanel(ch,guild); }
  else if(kind==="birthday"){
    setConfig(guild.id,"birthday_channel",ch.id);
    await ch.send(birthdayPanel());
  }
  else if(kind==="levelup"){
    setConfig(guild.id,"levelup_channel",ch.id);
    await ch.send(levelPanel());
  }
  else if(kind==="partnerships"){ const p=supportPanel("partnership"); await ch.send({embeds:[p.embed],components:[p.row]}); }
  else if(kind==="watchparty"){ await ch.send(watchpartyPanel()); }
  else if(kind==="gaming"){ await postSmartChannelGuide(ch); }
  else if(kind==="media"){ await ch.send(mediaPanel()); }
  else if(kind==="botcommands"){ await postSmartChannelGuide(ch); }
  else if(kind==="levelguide"){ await postSmartChannelGuide(ch); }
  else if(kind==="helpdesk"){ await ch.send(proTicketPanel()); await ch.send(helpPanel()); }
  else if(kind==="channel"){ await postSmartChannelGuide(ch); }
  else if(kind==="commands"){ await ch.send({embeds:[emb("🤖 HUB COMMAND GUIDE",`Type \`/help\` for the interactive category menu.\n\nExamples:\n\`/daily\`\n\`/rank\`\n\`/profile\`\n\`/fish\`\n\`/ticket open\`\n\`/lfg\`\n\`/shop show\``,0x5865F2)]}); }
  else if(kind==="music"){
    await ch.send(musicPanel());
  }
}



async function sendModerationDM(user,guild,title,description,color=0xED4245){
  try{
    await user.send({embeds:[emb(title,description,color).setFooter({text:guild.name})]});
    return true;
  }catch{
    return false;
  }
}

async function applyLevelRoles(guild,member,level){
  const roles=db.prepare(`SELECT * FROM level_roles WHERE guild_id=? AND level<=? ORDER BY level`).all(guild.id,level);
  for(const row of roles){
    if(!member.roles.cache.has(row.role_id)){
      await member.roles.add(row.role_id,"NovaHub level reward").catch(()=>{});
    }
  }
}

async function announceLevelUp(guild,member,result){
  const id=getConfig(guild.id,"levelup_channel");
  if(!id) return;
  const ch=await guild.channels.fetch(id).catch(()=>null);
  if(!ch?.isTextBased()) return;
  await ch.send({
    embeds:[emb("🎉 LEVEL UP!",
`${member} reached **Level ${result.level}**!

⭐ **${result.xp} XP**
Keep chatting and being active in NovaHub.`,0xF1C40F)]
  }).catch(()=>{});
}


client.on("guildCreate",async guild=>{
  try{
    ensureAutoPilotRow(guild.id);
    console.log(`Joined guild: ${guild.name} (${guild.id})`);

    // In automatic mode, attempt a safe existing-channel-only setup.
    if(getAutoPilotMode(guild.id)==="automatic"){
      const report=await runAutoPilot(guild);
      console.log(`AutoPilot initial setup ${guild.id}: configured=${report.configured.length} repaired=${report.repaired.length}`);
    }

    // Try to inform the owner without failing the bot if DMs are disabled.
    const owner=await guild.fetchOwner().catch(()=>null);
    if(owner){
      await owner.send({
        embeds:[
          new EmbedBuilder()
            .setTitle("✨ NovaCore is ready")
            .setDescription(
`Thanks for adding NovaCore to **${guild.name}**.

NovaCore AutoPilot can automatically detect and configure existing server channels.

Use:
\`/autopilot status\`
\`/autopilot run\`
\`/autopilot mode\`

NovaCore will not create dozens of channels automatically; it prefers your existing structure.`)
            .setColor(0x5865F2)
            .setFooter({text:"NovaCore • Public Bot"})
        ]
      }).catch(()=>{});
    }
  }catch(e){
    console.error("GUILD CREATE AUTOPILOT ERROR:",e.message);
  }
});

client.on("guildMemberAdd",async member=>{
  try{
    const auto=db.prepare(`SELECT * FROM autoroles WHERE guild_id=?`).all(member.guild.id);
    for(const r of auto) await member.roles.add(r.role_id).catch(()=>{});
    await updateServerCounters(member.guild).catch(()=>{});

    const chId=getConfig(member.guild.id,"welcome_channel");
    if(!chId) return;
    const ch=await member.guild.channels.fetch(chId).catch(()=>null);
    if(!ch?.isTextBased()) return;

    await ch.send(`# 👋 Willkommen bei NovaHub!

Hey ${member}, schön, dass du da bist! 🎉

Du bist unser **${member.guild.memberCount}. Mitglied**.

## Bitte starte hier:
📜 Lies dir die **Regeln** durch  
🎭 Wähle deine **Gaming-, Ping- und Farbrollen**  
📝 Stell dich gerne in **VORSTELLUNG** kurz vor  
💬 Komm danach in die **LOUNGE** und lern die Community kennen  
🎫 Bei Fragen kannst du jederzeit ein Ticket im Bereich **SUPPORT** erstellen.

Wir wünschen dir viel Spaß bei **NovaHub**!`);
  }catch(e){
    console.error("WELCOME ERROR:",e);
  }
});

setInterval(async()=>{
  for(const guild of client.guilds.cache.values()){
    const row=db.prepare(`SELECT * FROM persistent_messages WHERE guild_id=? AND kind='leaderboard'`).get(guild.id);
    if(!row) continue;
    const ch=await guild.channels.fetch(row.channel_id).catch(()=>null);
    if(!ch?.isTextBased()) continue;
    const msg=await ch.messages.fetch(row.message_id).catch(()=>null);
    if(msg) await msg.edit({embeds:[leaderboardEmbed(guild)]}).catch(()=>{});
  }
},60_000);



client.on("messageCreate",async message=>{
  try{
    if(!message.guild || message.author.bot) return;

    const guild=message.guild;
    const member=message.member;

    // Counting channel
    const countingChannel=getConfig(guild.id,"counting_channel");
    if(countingChannel && message.channelId===countingChannel){
      const row=db.prepare(`SELECT * FROM counting WHERE guild_id=?`).get(guild.id);
      const expected=(row?.current_number||0)+1;
      const given=Number(String(message.content).trim());

      if(!Number.isInteger(given) || given!==expected || row?.last_user_id===message.author.id){
        await message.react("❌").catch(()=>{});
        db.prepare(`INSERT OR REPLACE INTO counting(guild_id,channel_id,current_number,last_user_id) VALUES (?,?,0,NULL)`)
          .run(guild.id,message.channelId);
        await message.channel.send(`💥 Counting reset! Start again with **1**.`).catch(()=>{});
      }else{
        db.prepare(`INSERT OR REPLACE INTO counting(guild_id,channel_id,current_number,last_user_id) VALUES (?,?,?,?)`)
          .run(guild.id,message.channelId,given,message.author.id);
        await message.react("✅").catch(()=>{});
      }
    }

    // XP from normal activity, with anti-spam cooldown
    const key=`${guild.id}:${message.author.id}`;
    const now=Date.now();
    const last=xpCooldowns.get(key)||0;
    if(now-last<45_000) return;
    if(message.content.trim().length<2 && message.attachments.size===0) return;

    xpCooldowns.set(key,now);
    const xp=Math.floor(Math.random()*8)+8; // 8-15 XP
    const result=addXp(guild.id,message.author.id,xp);
    addBalance(guild.id,message.author.id,Math.floor(Math.random()*3)+1);

    if(result.levelUp && member){
      await applyLevelRoles(guild,member,result.level);
      await announceLevelUp(guild,member,result);
    }
  }catch(e){
    console.error("MESSAGE/XP ERROR:",e.message);
  }
});

client.on("voiceStateUpdate",async(oldState,newState)=>{
  const guild=newState.guild;
  const cfg=db.prepare(`SELECT * FROM temp_voice WHERE guild_id=?`).get(guild.id);
  if(cfg && newState.channelId===cfg.lobby_channel_id && newState.member){
    const ch=await guild.channels.create({
      name:`🔊 ${newState.member.user.username}'s Room`.slice(0,90),
      type:ChannelType.GuildVoice,
      parent:cfg.category_id||undefined
    });
    db.prepare(`INSERT OR REPLACE INTO temp_voice_channels(guild_id,channel_id,owner_id) VALUES (?,?,?)`).run(guild.id,ch.id,newState.member.id);
    await newState.setChannel(ch).catch(()=>{});
  }
  if(oldState.channelId){
    const row=db.prepare(`SELECT * FROM temp_voice_channels WHERE channel_id=?`).get(oldState.channelId);
    if(row){
      const ch=await guild.channels.fetch(oldState.channelId).catch(()=>null);
      if(ch && ch.members.size===0){
        db.prepare(`DELETE FROM temp_voice_channels WHERE channel_id=?`).run(ch.id);
        await ch.delete().catch(()=>{});
      }
    }
  }
  await updateServerCounters(guild).catch(()=>{});
});

client.on("messageReactionAdd",async(reaction,user)=>{
  if(user.bot) return;
  if(reaction.partial) await reaction.fetch().catch(()=>{});
  const message=reaction.message;
  const guild=message.guild;
  if(!guild || reaction.emoji.name!=="⭐") return;
  const starChId=getConfig(guild.id,"starboard_channel");
  if(!starChId) return;
  const threshold=Number(getConfig(guild.id,"starboard_threshold")||3);
  if(reaction.count<threshold) return;
  const starCh=await guild.channels.fetch(starChId).catch(()=>null);
  if(!starCh?.isTextBased()) return;
  const existing=db.prepare(`SELECT * FROM starboard_posts WHERE guild_id=? AND source_message_id=?`).get(guild.id,message.id);
  const description=`${message.content||"*No text content*"}\n\n[Jump to message](${message.url})`;
  const e=emb(`⭐ ${reaction.count} stars • #${message.channel?.name||"channel"}`,description,0xF1C40F)
    .setAuthor({name:message.author?.tag||"Unknown",iconURL:message.author?.displayAvatarURL()||undefined});
  const img=message.attachments.first()?.url;
  if(img) e.setImage(img);
  if(existing){
    const m=await starCh.messages.fetch(existing.starboard_message_id).catch(()=>null);
    if(m) return m.edit({embeds:[e]}).catch(()=>{});
  }
  const posted=await starCh.send({embeds:[e]});
  db.prepare(`INSERT OR REPLACE INTO starboard_posts(guild_id,source_message_id,starboard_message_id) VALUES (?,?,?)`)
    .run(guild.id,message.id,posted.id);
});

setInterval(async()=>{
  for(const guild of client.guilds.cache.values()){
    await updateServerCounters(guild).catch(()=>{});
  }
},120_000);

setInterval(async()=>{
  const now=new Date();
  if(now.getHours()!==9) return;
  for(const guild of client.guilds.cache.values()) await birthdayCheck(guild).catch(()=>{});
},60*60*1000);


setInterval(async()=>{
  const rows=db.prepare(`SELECT * FROM giveaways WHERE ended=0 AND ends_at<=?`).all(Date.now());
  for(const row of rows){
    const guild=client.guilds.cache.get(row.guild_id);
    const ch=guild?await guild.channels.fetch(row.channel_id).catch(()=>null):null;
    const msg=ch?.isTextBased()?await ch.messages.fetch(row.message_id).catch(()=>null):null;
    if(msg){
      const reaction=msg.reactions.cache.get("🎉");
      const users=reaction?(await reaction.users.fetch()).filter(u=>!u.bot):null;
      const winner=users?.size?users.random():null;
      await ch.send(winner?`🎉 Congratulations ${winner}! You won **${row.prize}**!`:`🎉 Giveaway for **${row.prize}** ended with no entrants.`);
    }
    db.prepare(`UPDATE giveaways SET ended=1 WHERE message_id=?`).run(row.message_id);
  }
},15_000);


client.once("clientReady", async readyClient=>{
  console.log(`NovaCore online as ${readyClient.user.tag}`);
  console.log(`Guilds: ${readyClient.guilds.cache.size}`);
});

client.on("error",err=>console.error("Discord client error:",err));
client.on("warn",msg=>console.warn("Discord warning:",msg));

client.on("interactionCreate",async i=>{

  // /setup type: autocomplete
  if(i.isAutocomplete() && i.commandName==="setup"){
    try{
      const focused=String(i.options.getFocused()||"").toLowerCase().trim();
      const matches=SETUP_TYPES
        .filter(([id,label])=>{
          const hay=`${id} ${label}`.toLowerCase();
          return !focused || hay.includes(focused);
        })
        .slice(0,25)
        .map(([id,label])=>({
          name:`${label} — ${id}`.slice(0,100),
          value:id
        }));

      return await i.respond(matches);
    }catch(err){
      console.error("SETUP AUTOCOMPLETE ERROR:",err?.message||err);
      return;
    }
  }



  if(i.isButton() && i.customId==="game_rps"){
    return i.reply({
      embeds:[emb("🪨 ROCK PAPER SCISSORS","Choose your move. A win gives **5 NovaCoins**.",0x5865F2)],
      components:[rpsRow()],
      ephemeral:true
    });
  }

  if(i.isButton() && i.customId.startsWith("rps_")){
    const choice=i.customId.replace("rps_","");
    const options=["rock","paper","scissors"];
    const bot=options[Math.floor(Math.random()*options.length)];
    const beats={rock:"scissors",paper:"rock",scissors:"paper"};
    let result="draw";
    if(beats[choice]===bot) result="win";
    else if(beats[bot]===choice) result="lose";

    if(result==="win") addBalance(i.guild.id,i.user.id,5);

    const emoji={rock:"🪨",paper:"📄",scissors:"✂️"};
    return i.update({
      embeds:[emb(
        result==="win"?"🏆 YOU WIN":result==="lose"?"💀 HUB WINS":"🤝 DRAW",
        `You: ${emoji[choice]} **${choice}**\nHUB: ${emoji[bot]} **${bot}**${result==="win"?"\n\n+ **5 NovaCoins**":""}`,
        result==="win"?0x57F287:result==="lose"?0xED4245:0xFEE75C
      )],
      components:[]
    });
  }

  if(i.isButton() && i.customId==="game_guess"){
    const secret=Math.floor(Math.random()*20)+1;
    gameSessions.set(userGameKey(i.guild.id,i.user.id,"guess"),{secret,expires:Date.now()+120000});

    const modal=new ModalBuilder().setCustomId("game_guess_modal").setTitle("Guess the Number");
    const input=new TextInputBuilder()
      .setCustomId("guess")
      .setLabel("Choose a number from 1 to 20")
      .setPlaceholder("1-20")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(2);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return i.showModal(modal);
  }

  if(i.isModalSubmit() && i.customId==="game_guess_modal"){
    const key=userGameKey(i.guild.id,i.user.id,"guess");
    const session=gameSessions.get(key);
    if(!session || session.expires<Date.now()){
      gameSessions.delete(key);
      return i.reply({content:"⌛ That guessing game expired. Start a new one.",ephemeral:true});
    }

    const value=Number(i.fields.getTextInputValue("guess"));
    if(!Number.isInteger(value) || value<1 || value>20){
      return i.reply({content:"❌ Enter a whole number from **1 to 20**.",ephemeral:true});
    }

    gameSessions.delete(key);
    const win=value===session.secret;
    if(win) addBalance(i.guild.id,i.user.id,10);
    return i.reply({
      content:win
        ? `🎯 Correct! The number was **${session.secret}**. You won **10 NovaCoins**.`
        : `❌ Not this time. You guessed **${value}**; the number was **${session.secret}**.`,
      ephemeral:true
    });
  }

  if(i.isButton() && i.customId==="game_trivia"){
    const q=triviaQuestions[Math.floor(Math.random()*triviaQuestions.length)];
    const id=Math.random().toString(36).slice(2,8);
    gameSessions.set(`trivia:${id}`,{q,owner:i.user.id,expires:Date.now()+60000});
    return i.reply({
      embeds:[emb("🧠 TRIVIA",`${q.q}\n\nCorrect answer: **+7 NovaCoins**`,0x5865F2)],
      components:[triviaRow(id,q)],
      ephemeral:true
    });
  }

  if(i.isButton() && i.customId.startsWith("trivia_")){
    const [,id,indexRaw]=i.customId.split("_");
    const session=gameSessions.get(`trivia:${id}`);
    if(!session || session.expires<Date.now()){
      gameSessions.delete(`trivia:${id}`);
      return i.update({content:"⌛ Trivia expired.",embeds:[],components:[]});
    }
    if(session.owner!==i.user.id){
      return i.reply({content:"This trivia question belongs to another player.",ephemeral:true});
    }
    gameSessions.delete(`trivia:${id}`);
    const index=Number(indexRaw);
    const win=index===session.q.correct;
    if(win) addBalance(i.guild.id,i.user.id,7);
    return i.update({
      embeds:[emb(
        win?"✅ CORRECT":"❌ WRONG",
        `${session.q.q}\n\nCorrect answer: **${session.q.a[session.q.correct]}**${win?"\n\n+ **7 NovaCoins**":""}`,
        win?0x57F287:0xED4245
      )],
      components:[]
    });
  }

  if(i.isButton() && i.customId==="game_coinflip"){
    ensureUser(i.guild.id,i.user.id);
    const side=Math.random()<0.5?"Heads":"Tails";
    return i.reply({content:`🪙 **${side}!**`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="game_slots"){
    ensureUser(i.guild.id,i.user.id);
    const row=db.prepare(`SELECT balance FROM users WHERE guild_id=? AND user_id=?`).get(i.guild.id,i.user.id);
    const balance=row?.balance||0;
    const cost=5;
    if(balance<cost) return i.reply({content:`❌ You need **${cost} NovaCoins** to play Slots.`,ephemeral:true});

    addBalance(i.guild.id,i.user.id,-cost);
    const icons=["🍒","🍋","💎","⭐","7️⃣"];
    const reels=[0,1,2].map(()=>icons[Math.floor(Math.random()*icons.length)]);
    let reward=0;
    if(reels[0]===reels[1] && reels[1]===reels[2]) reward=30;
    else if(reels[0]===reels[1] || reels[1]===reels[2] || reels[0]===reels[2]) reward=10;
    if(reward) addBalance(i.guild.id,i.user.id,reward);

    return i.reply({
      content:`🎰 **${reels.join(" | ")}**\n${reward?`You won **${reward} NovaCoins**!`:`No win — cost **${cost} NovaCoins**.`}`,
      ephemeral:true
    });
  }

  if(i.isButton() && i.customId.startsWith("guide_")){
    const cat=i.customId.replace("guide_","");
    const texts={
      music:"🎵 `/play`, `/queue`, `/playing`, `/skip`, `/pause`, `/resume`, `/shuffle`, `/stop`, `/leave`",
      games:"🎮 `/lfg`, `/fish`, `/coin`, `/blackjack`, `/8ball`, `/character`",
      economy:"🏆 `/rank`, `/profile`, `/leaderboard`, `/balance`, `/daily`, `/shop show`",
      support:"🎫 `/ticket open`, `/report`, `/suggestion`, `/help`"
    };
    return i.reply({content:texts[cat]||"Use `/help`.",ephemeral:true});
  }


  if(i.isButton() && i.customId==="birthday_set_btn"){
    const modal=new ModalBuilder().setCustomId("birthday_set_modal").setTitle("Set Birthday");
    const input=new TextInputBuilder()
      .setCustomId("date")
      .setLabel("Birthday (DD-MM)")
      .setPlaceholder("16-09")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(5);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return i.showModal(modal);
  }

  if(i.isModalSubmit() && i.customId==="birthday_set_modal"){
    const date=i.fields.getTextInputValue("date").trim();
    if(!/^(0[1-9]|[12]\d|3[01])-(0[1-9]|1[0-2])$/.test(date)){
      return i.reply({content:"❌ Use the format **DD-MM**, for example `16-09`.",ephemeral:true});
    }
    ensureUser(i.guild.id,i.user.id);
    db.prepare(`UPDATE users SET birthday=? WHERE guild_id=? AND user_id=?`).run(date,i.guild.id,i.user.id);
    return i.reply({content:`🎂 Birthday saved as **${date}**.`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="birthday_help_btn"){
    return i.reply({content:"🎂 Press **Set Birthday** and enter your date as `DD-MM`. HUB can announce birthdays in the configured birthday channel.",ephemeral:true});
  }

  if(i.isButton() && i.customId==="counting_rules_btn"){
    return i.reply({content:"🔢 Start at 1, count up by exactly one, and never post two numbers in a row yourself. A wrong number resets the count.",ephemeral:true});
  }

  if(i.isButton() && i.customId==="counting_status_btn"){
    const row=db.prepare(`SELECT current_number FROM counting WHERE guild_id=?`).get(i.guild.id);
    return i.reply({content:`🔢 Current number: **${row?.current_number||0}**`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="starboard_help_btn"){
    return i.reply({content:"⭐ React to great messages with ⭐. Once a message reaches the configured threshold, HUB posts it to the Starboard.",ephemeral:true});
  }

  if(i.isButton() && i.customId==="starboard_status_btn"){
    const threshold=Number(getConfig(i.guild.id,"starboard_threshold")||3);
    return i.reply({content:`⭐ Current Starboard threshold: **${threshold} stars**`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="partnership_ticket_create"){
    const result=await createTypedTicket(i,"partnership","Please post your server/community information and partnership proposal.");
    if(result.existing) return i.reply({content:`You already have an open ticket: <#${result.existing.channel_id}>`,ephemeral:true});
    return i.reply({content:`🤝 Partnership ticket created: ${result.channel}`,ephemeral:true});
  }


  if(i.isButton() && i.customId==="suggest_open_modal"){
    const modal=new ModalBuilder().setCustomId("suggest_modal").setTitle("NovaHub Suggestion");
    const input=new TextInputBuilder().setCustomId("text").setLabel("What should we improve or add?").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return i.showModal(modal);
  }

  if(i.isModalSubmit() && i.customId==="suggest_modal"){
    const channelId=getConfig(i.guild.id,"suggestions_channel");
    const ch=channelId?await i.guild.channels.fetch(channelId).catch(()=>null):null;
    if(!ch?.isTextBased()) return i.reply({content:"Suggestions channel is not configured.",ephemeral:true});
    const text=i.fields.getTextInputValue("text");
    const controls=new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("suggest_accept").setLabel("Accept").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("suggest_planned").setLabel("Planned").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("suggest_deny").setLabel("Deny").setStyle(ButtonStyle.Danger)
    );
    const msg=await ch.send({embeds:[emb("💡 New Suggestion",`${text}\n\nSubmitted by ${i.user}`,0x3498DB)],components:[controls]});
    await msg.react("👍").catch(()=>{}); await msg.react("👎").catch(()=>{});
    return i.reply({content:`✅ Suggestion submitted: ${msg.url}`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="qotd_answer_modal"){
    const modal=new ModalBuilder().setCustomId("qotd_modal").setTitle("Question of the Day");
    const input=new TextInputBuilder().setCustomId("answer").setLabel("Your answer").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return i.showModal(modal);
  }

  if(i.isModalSubmit() && i.customId==="qotd_modal"){
    const answer=i.fields.getTextInputValue("answer");
    await i.channel.send({embeds:[emb("💬 QOTD Answer",`${answer}\n\n— ${i.user}`,0x9B59B6)]});
    return i.reply({content:"✅ Answer posted.",ephemeral:true});
  }

  if(i.isButton() && i.customId.startsWith("quiz_answer:")){
    const [,key,idxRaw]=i.customId.split(":");
    const correct=Number(getConfig(i.guild.id,`quiz_${key}`));
    const idx=Number(idxRaw);
    return i.reply({content:idx===correct?"✅ Correct!":"❌ Not quite — try the next quiz!",ephemeral:true});
  }

  if(i.isButton() && i.customId.startsWith("ticket_type:")){
    const type=i.customId.split(":")[1];
    const result=await createTypedTicket(i,type,`**Ticket type:** ${type.toUpperCase()}\nPlease explain the situation clearly below.`);
    if(result.existing) return i.reply({content:`You already have an open ticket: <#${result.existing.channel_id}>`,ephemeral:true});
    return i.reply({content:`✅ ${type} ticket created: ${result.channel}`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="task_list_button"){
    const rows=db.prepare(`SELECT * FROM team_tasks WHERE guild_id=? AND status='open' ORDER BY id DESC LIMIT 15`).all(i.guild.id);
    const text=rows.map(r=>`**#${r.id}** ${r.title}${r.assigned_user_id?` → <@${r.assigned_user_id}>`:""}${r.details?`\n${r.details}`:""}`).join("\n\n")||"No open tasks.";
    return i.reply({embeds:[emb("📋 Open Team Tasks",text,0x5865F2)],ephemeral:true});
  }

  if(i.isButton() && (i.customId.startsWith("media_approve:") || i.customId.startsWith("media_deny:"))){
    if(!i.member.permissions.has(PermissionFlagsBits.ManageMessages)) return i.reply({content:"Staff only.",ephemeral:true});
    const [action,idRaw]=i.customId.split(":");
    const row=db.prepare(`SELECT * FROM media_submissions WHERE id=? AND guild_id=?`).get(Number(idRaw),i.guild.id);
    if(!row || row.status!=="pending") return i.reply({content:"Submission is already handled.",ephemeral:true});
    if(action==="media_deny"){
      db.prepare(`UPDATE media_submissions SET status='denied' WHERE id=?`).run(row.id);
      await i.message.edit({components:[]}).catch(()=>{});
      return i.reply("❌ Submission denied.");
    }
    const target=await i.guild.channels.fetch(row.target_channel_id).catch(()=>null);
    if(!target?.isTextBased()) return i.reply({content:"Target channel unavailable.",ephemeral:true});
    const payload={content:`${row.text||""}\n\nSubmitted by <@${row.user_id}>`.trim()};
    if(row.attachment_url) payload.files=[row.attachment_url];
    await target.send(payload);
    db.prepare(`UPDATE media_submissions SET status='approved' WHERE id=?`).run(row.id);
    await i.message.edit({components:[]}).catch(()=>{});
    return i.reply(`✅ Approved and sent to ${target}.`);
  }



  if(i.isButton() && i.customId==="music_search_btn"){
    const modal=new ModalBuilder().setCustomId("music_search_modal").setTitle("Search & Play Music");
    const input=new TextInputBuilder()
      .setCustomId("query")
      .setLabel("Song or artist")
      .setPlaceholder("The Weeknd Blinding Lights")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(100);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return i.showModal(modal);
  }

  if(i.isModalSubmit() && i.customId==="music_search_modal"){
    await i.deferReply({ephemeral:false});
    try{
      const result=await searchAndPlay(i,i.fields.getTextInputValue("query"));
      return i.editReply({embeds:[result.embed],components:result.components});
    }catch(e){
      return i.editReply(`❌ ${e.message}`);
    }
  }

  if(i.isButton() && i.customId==="music_voice_test_btn"){
    await i.deferReply({ephemeral:true});
    try{
      await playVoiceTest(i);
      return i.editReply("🧪 Voice test started. You should hear a short tone for about 2 seconds.");
    }catch(e){
      console.error("VOICE TEST ERROR:",e);
      return i.editReply(`❌ Voice test failed: **${e.message}**`);
    }
  }

  if(i.isButton() && i.customId==="music_pause_btn"){
    const st=getOrCreatePlayer(i.guild.id);
    st.player.pause();
    return i.reply({content:"⏸️ Music paused.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="music_resume_btn"){
    const st=getOrCreatePlayer(i.guild.id);
    st.player.unpause();
    return i.reply({content:"▶️ Music resumed.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="music_skip_btn"){
    const st=getOrCreatePlayer(i.guild.id);
    if(!st.current && !st.queue.length) return i.reply({content:"ℹ️ Nothing to skip.",ephemeral:true});
    st.player.stop(true);
    return i.reply({content:st.queue.length?"⏭️ Skipped. Loading the next track…":"⏭️ Skipped.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="music_stop_btn"){
    const st=getOrCreatePlayer(i.guild.id);
    st.queue.length=0;
    st.player.stop(true);
    return i.reply({content:"⏹️ Playback stopped and queue cleared.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="music_leave_btn"){
    const c=getVoiceConnection(i.guild.id);
    const st=players.get(i.guild.id);
    if(st?.player) st.player.stop(true);
    players.delete(i.guild.id);
    if(c) c.destroy();
    return i.reply({content:c?"👋 HUB left voice.":"ℹ️ HUB is not in voice.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="music_now_btn"){
    const st=getOrCreatePlayer(i.guild.id);
    return i.reply({content:st.current?`🎵 Now playing: **${st.current.title}**`:"Nothing is playing.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="music_queue_btn"){
    const st=getOrCreatePlayer(i.guild.id);
    const lines=[];
    if(st.current) lines.push(`**Now:** ${st.current.title}`);
    st.queue.slice(0,10).forEach((t,n)=>lines.push(`**${n+1}.** ${t.title}`));
    if(st.queue.length>10) lines.push(`…and ${st.queue.length-10} more.`);
    return i.reply({content:lines.length?`📜 **MUSIC QUEUE**\n${lines.join("\n")}`:"📜 Queue is empty.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="music_help_btn"){
    return i.reply({content:"🎵 Join a voice channel and press **Search & Play**, or use `/play song:<title>`. No URL is needed for normal music search.",ephemeral:true});
  }

  if(i.isButton() && i.customId==="level_rank_btn"){
    ensureUser(i.guild.id,i.user.id);
    const row=userRow(i.guild.id,i.user.id);
    return i.reply({content:`📈 ${i.user}: **Level ${row.level}** • **${row.xp} XP**`,ephemeral:true});
  }
  if(i.isButton() && i.customId==="level_profile_btn"){
    ensureUser(i.guild.id,i.user.id);
    const row=userRow(i.guild.id,i.user.id);
    return i.reply({content:`👤 Level **${row.level}** • ${row.xp} XP • 💰 ${row.balance} coins`,ephemeral:true});
  }
  if(i.isButton() && i.customId==="level_balance_btn"){
    ensureUser(i.guild.id,i.user.id);
    const row=userRow(i.guild.id,i.user.id);
    return i.reply({content:`💰 Your balance: **${row.balance} coins**`,ephemeral:true});
  }
  if(i.isButton() && i.customId==="level_daily_btn"){
    ensureUser(i.guild.id,i.user.id);
    const row=userRow(i.guild.id,i.user.id);
    const now=Date.now(),day=86400000;
    if(now-row.last_daily<day){
      const hours=Math.ceil((day-(now-row.last_daily))/3600000);
      return i.reply({content:`⏳ Daily already claimed. Try again in about **${hours}h**.`,ephemeral:true});
    }
    const reward=250;
    db.prepare(`UPDATE users SET balance=balance+?, last_daily=? WHERE guild_id=? AND user_id=?`).run(reward,now,i.guild.id,i.user.id);
    return i.reply({content:`🎁 Daily claimed: **+${reward} coins**`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="media_submit_help_btn"){
    return i.reply({content:"📤 Use `/send in`, choose the target channel, add text and/or a file. Staff will Approve or Deny it before publishing.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="media_youtube_help_btn"){
    return i.reply({content:"📺 Use `/youtube video query:<direct YouTube URL>` or `/stream post` for YouTube/Twitch/Kick links.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="media_watch_help_btn"){
    return i.reply({content:"🍿 Use `/watchparty start` with a title and your own permitted file or legal link.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="watch_help_btn"){
    return i.reply({content:"🍿 Use `/watchparty start title:...` and optionally attach a file/link and enable a temporary voice room.",ephemeral:true});
  }
  if(i.isButton() && i.customId==="stream_help_btn"){
    return i.reply({content:"🔴 Use `/stream post platform:... title:... url:...` to publish a stream/video card.",ephemeral:true});
  }

  if(i.isButton() && i.customId==="verify_me"){
    const roleId=getConfig(i.guild.id,"verified_role");
    if(!roleId) return i.reply({content:"Verification is not configured.",ephemeral:true});
    const member=await i.guild.members.fetch(i.user.id);
    if(member.roles.cache.has(roleId)) return i.reply({content:"✅ You are already verified.",ephemeral:true});
    await member.roles.add(roleId);
    return i.reply({content:`✅ Verified! You now have <@&${roleId}>.`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="ticket_create"){
    const existing=db.prepare(`SELECT * FROM tickets WHERE guild_id=? AND user_id=? AND status='open'`).get(i.guild.id,i.user.id);
    if(existing) return i.reply({content:`You already have an open ticket: <#${existing.channel_id}>`,ephemeral:true});
    const ch=await i.guild.channels.create({
      name:`ticket-${i.user.username}`.slice(0,90),
      type:ChannelType.GuildText,
      permissionOverwrites:[
        {id:i.guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},
        {id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}
      ]
    });
    db.prepare(`INSERT INTO tickets(guild_id,channel_id,user_id,created_at) VALUES (?,?,?,?)`).run(i.guild.id,ch.id,i.user.id,Date.now());
    await ch.send({content:`${i.user}`,embeds:[emb("🎫 Ticket Opened",`Welcome ${i.user}. Please describe your issue and staff will help you soon.`)],components:[ticketControlRow()]});
    return i.reply({content:`✅ Ticket created: ${ch}`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="ticket_claim"){
    if(!i.member.permissions.has(PermissionFlagsBits.ManageMessages)) return i.reply({content:"Staff only.",ephemeral:true});
    return i.reply(`🙋 Ticket claimed by ${i.user}.`);
  }

  if(i.isButton() && i.customId==="ticket_transcript"){
    const t=db.prepare(`SELECT * FROM tickets WHERE guild_id=? AND channel_id=? AND status='open'`).get(i.guild.id,i.channelId);
    if(!t) return i.reply({content:"This is not an active ticket.",ephemeral:true});
    await i.deferReply({ephemeral:true});
    const buf=await makeTranscript(i.channel);
    const file=new AttachmentBuilder(buf,{name:`ticket-${i.channelId}.txt`});
    return i.editReply({content:"📄 Transcript generated.",files:[file]});
  }

  if(i.isButton() && i.customId==="ticket_close_btn"){
    const t=db.prepare(`SELECT * FROM tickets WHERE guild_id=? AND channel_id=? AND status='open'`).get(i.guild.id,i.channelId);
    if(!t) return i.reply({content:"This is not an active ticket.",ephemeral:true});
    db.prepare(`UPDATE tickets SET status='closed' WHERE id=?`).run(t.id);
    await i.reply("🔒 Ticket closing in 5 seconds...");
    setTimeout(()=>i.channel.delete().catch(()=>{}),5000);
    return;
  }

  if(i.isButton() && i.customId.startsWith("suggest_")){
    if(!i.member.permissions.has(PermissionFlagsBits.ManageMessages)) return i.reply({content:"Staff only.",ephemeral:true});
    const action=i.customId.split("_")[1];
    const labels={accept:"✅ Accepted",deny:"❌ Denied",planned:"🟡 Planned"};
    await i.message.edit({content:`${labels[action]||action} by ${i.user}`,components:i.message.components});
    return i.reply({content:`Suggestion marked **${labels[action]}**.`,ephemeral:true});
  }

  if(i.isStringSelectMenu() && i.customId==="interactive_shop"){
    const roleId=i.values[0];
    const row=db.prepare(`SELECT * FROM shop_roles WHERE guild_id=? AND role_id=?`).get(i.guild.id,roleId);
    if(!row) return i.reply({content:"❌ This shop item no longer exists.",ephemeral:true});
    const member=await i.guild.members.fetch(i.user.id);
    if(member.roles.cache.has(roleId)) return i.reply({content:"✅ You already own this role.",ephemeral:true});
    const user=ensureUser(i.guild.id,i.user.id);
    if(user.balance<row.price) return i.reply({content:`❌ You need **${row.price} coins**. Your balance: **${user.balance}**.`,ephemeral:true});
    await member.roles.add(roleId);
    db.prepare(`UPDATE users SET balance=balance-? WHERE guild_id=? AND user_id=?`).run(row.price,i.guild.id,i.user.id);
    return i.reply({content:`🛍️ Purchase complete! You received <@&${roleId}> for **${row.price} coins**.`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="shop_balance"){
    const user=ensureUser(i.guild.id,i.user.id);
    return i.reply({content:`💰 Your balance: **${user.balance} coins**`,ephemeral:true});
  }

  if(i.isButton() && i.customId==="shop_refresh"){
    return i.update({embeds:[shopEmbed(i.guild)],components:i.message.components});
  }

  if(i.isStringSelectMenu() && i.customId==="game_roles"){
    const member=await i.guild.members.fetch(i.user.id);
    const gameRoleIds=(await ensureGameRoles(i.guild)).map(x=>x.role.id);
    const selected=new Set(i.values);
    for(const rid of gameRoleIds){
      if(selected.has(rid) && !member.roles.cache.has(rid)) await member.roles.add(rid).catch(()=>{});
      if(!selected.has(rid) && member.roles.cache.has(rid)) await member.roles.remove(rid).catch(()=>{});
    }
    return i.reply({content:`✅ Game roles updated: ${i.values.length?i.values.map(x=>`<@&${x}>`).join(" "):"none"}`,ephemeral:true});
  }

  if(i.isStringSelectMenu() && i.customId==="lfg_game"){
    const game=i.values[0];
    const role=i.guild.roles.cache.find(r=>r.name.toLowerCase()===game.toLowerCase());
    const owner=await i.guild.members.fetch(i.user.id);
    const party=await createLfgParty(i.guild,owner,game,"Looking for players",5,i.channel);

    const msg=await i.channel.send({
      content:role?`${role}`:undefined,
      embeds:[emb(`🎮 LFG • ${game}`,
`${i.user} is looking for players!

🔊 Party voice: ${party.voice}
👥 Max players: **5**
✅ Press **Join Party** to get access and join the group.

If you are already connected to voice, HUB will move you into the party room automatically.`,0x2ECC71)],
      components:[lfgPartyRow(party.id,i.user.id,game)],
      allowedMentions:{roles:role?[role.id]:[]}
    });
    db.prepare(`UPDATE lfg_parties SET message_id=? WHERE id=?`).run(msg.id,party.id);
    return i.reply({content:`✅ Your ${game} party is ready: ${msg.url}
Voice: ${party.voice}`,ephemeral:true});
  }


  if(i.isButton() && i.customId.startsWith("lfg_join2:")){
    const partyId=Number(i.customId.split(":")[1]);
    const party=db.prepare(`SELECT * FROM lfg_parties WHERE id=? AND guild_id=? AND status='open'`).get(partyId,i.guild.id);
    if(!party) return i.reply({content:"❌ This party is closed.",ephemeral:true});

    const count=db.prepare(`SELECT COUNT(*) c FROM lfg_party_members WHERE party_id=?`).get(partyId).c;
    if(count>=party.slots) return i.reply({content:"❌ This party is full.",ephemeral:true});

    const member=await i.guild.members.fetch(i.user.id);
    const vc=await i.guild.channels.fetch(party.voice_channel_id).catch(()=>null);
    if(!vc) return i.reply({content:"❌ Party voice channel no longer exists.",ephemeral:true});

    await vc.permissionOverwrites.edit(member.id,{
      ViewChannel:true,Connect:true,Speak:true
    }).catch(()=>{});
    db.prepare(`INSERT OR IGNORE INTO lfg_party_members(party_id,user_id) VALUES (?,?)`).run(partyId,member.id);

    if(member.voice?.channelId) await member.voice.setChannel(vc).catch(()=>{});

    return i.reply({content:`✅ ${i.user} joined the party! Voice: ${vc}`});
  }

  if(i.isButton() && i.customId.startsWith("lfg_leave2:")){
    const partyId=Number(i.customId.split(":")[1]);
    const party=db.prepare(`SELECT * FROM lfg_parties WHERE id=? AND guild_id=?`).get(partyId,i.guild.id);
    if(!party) return i.reply({content:"Party not found.",ephemeral:true});
    if(party.owner_id===i.user.id) return i.reply({content:"The party owner must use **Close Party** instead.",ephemeral:true});
    db.prepare(`DELETE FROM lfg_party_members WHERE party_id=? AND user_id=?`).run(partyId,i.user.id);
    const vc=await i.guild.channels.fetch(party.voice_channel_id).catch(()=>null);
    if(vc) await vc.permissionOverwrites.delete(i.user.id).catch(()=>{});
    const member=await i.guild.members.fetch(i.user.id);
    if(member.voice?.channelId===party.voice_channel_id) await member.voice.disconnect("Left LFG party").catch(()=>{});
    return i.reply({content:`↩️ ${i.user} left the party.`});
  }

  if(i.isButton() && i.customId.startsWith("lfg_close2:")){
    const [,partyIdRaw,ownerId]=i.customId.split(":");
    if(i.user.id!==ownerId && !i.member.permissions.has(PermissionFlagsBits.ManageChannels))
      return i.reply({content:"Only the party owner or staff can close this party.",ephemeral:true});
    await closeLfgParty(i.guild,Number(partyIdRaw));
    await i.message.edit({components:[]}).catch(()=>{});
    return i.reply("🔒 Party closed and voice channel removed.");
  }

  if(i.isButton() && i.customId.startsWith("lfg_join:")){
    const [,ownerId,game]=i.customId.split(":");
    return i.reply({content:`🎮 ${i.user} wants to join <@${ownerId}>'s **${game}** party!`});
  }

  if(i.isButton() && i.customId.startsWith("lfg_close:")){
    const ownerId=i.customId.split(":")[1];
    if(i.user.id!==ownerId && !i.member.permissions.has(PermissionFlagsBits.ManageMessages))
      return i.reply({content:"Only the LFG owner or staff can close this.",ephemeral:true});
    await i.message.edit({components:[]});
    return i.reply({content:"🔒 LFG closed.",ephemeral:true});
  }

  if(i.isStringSelectMenu() && i.customId==="novacore_help"){
    return i.update(helpMenu(i.values[0]));
  }
  if(!i.isChatInputCommand() || !i.guild) return;
  const g=i.guild, uid=i.user.id, name=i.commandName;
  ensureUser(g.id,uid);

  try{
    if(name==="help" || name==="commands"){
      return i.reply({...helpMenu("community"),ephemeral:true});
    }
    if(name==="dashboard") return i.reply({embeds:[emb("NovaCore Dashboard","Web dashboard is planned for Phase 2.\nFor now use `/commands` and `/server`.")]});
    if(name==="vote") return i.reply("⭐ NovaCore is private for NovaHub, so there is no public vote page yet.");

    if(name==="profile"){
      const u=i.options.getUser("user")||i.user, row=ensureUser(g.id,u.id);
      return i.reply({embeds:[emb(`👤 ${u.username}`,`Level: **${row.level}**\nXP: **${row.xp}**\nBalance: **${row.balance}** coins\nBirthday: **${row.birthday||"not set"}**`)]});
    }
    if(name==="rank"){
      const u=i.options.getUser("user")||i.user, row=ensureUser(g.id,u.id);
      return i.reply(`⚡ ${u}: Level **${row.level}** · XP **${row.xp}**`);
    }
    if(name==="leaderboard"){
      const rows=topUsers(g.id,"xp",10);
      const lines=rows.map((r,n)=>`${n+1}. <@${r.user_id}> — Level ${r.level} · ${r.xp} XP`);
      return i.reply({embeds:[emb("🏆 Leaderboard",lines.join("\n")||"No data yet.")]});
    }
    if(name==="balance"){
      const u=i.options.getUser("user")||i.user,row=ensureUser(g.id,u.id);
      return i.reply(`💰 ${u}: **${row.balance} coins**`);
    }
    if(name==="daily"){
      const row=ensureUser(g.id,uid), now=Date.now(), wait=23*60*60*1000;
      if(now-row.last_daily<wait) return i.reply({content:"⏳ You already claimed your daily reward.",ephemeral:true});
      const reward=Math.floor(Math.random()*151)+100;
      db.prepare(`UPDATE users SET balance=balance+?, last_daily=? WHERE guild_id=? AND user_id=?`).run(reward,now,g.id,uid);
      return i.reply(`🎁 Daily reward: **${reward} coins**`);
    }
    if(name==="birthday"){
      const date=i.options.getString("date");
      db.prepare(`UPDATE users SET birthday=? WHERE guild_id=? AND user_id=?`).run(date,g.id,uid);
      return i.reply({content:`🎂 Birthday saved as **${date}**.`,ephemeral:true});
    }
    if(name==="afk"){
      const reason=i.options.getString("reason")||"AFK";
      db.prepare(`UPDATE users SET afk_reason=?, afk_since=? WHERE guild_id=? AND user_id=?`).run(reason,Date.now(),g.id,uid);
      return i.reply(`💤 ${i.user} is now AFK: ${reason}`);
    }
    if(name==="reminder"){
      const mins=i.options.getInteger("minutes"), text=i.options.getString("text");
      db.prepare(`INSERT INTO reminders(guild_id,user_id,channel_id,text,due_at) VALUES (?,?,?,?,?)`).run(g.id,uid,i.channelId,text,Date.now()+mins*60_000);
      return i.reply({content:`⏰ Reminder set for **${mins} min**.`,ephemeral:true});
    }
    if(name==="suggest"){
      const text=i.options.getString("text");
      const m=await i.reply({content:`💡 **Suggestion by ${i.user}:**\n${text}`,fetchReply:true});
      await m.react("👍"); await m.react("👎"); return;
    }
    if(name==="report"){
      const u=i.options.getUser("user"), reason=i.options.getString("reason");
      return i.reply({content:`🚨 Report received for **${u.tag}**: ${reason}`,ephemeral:true});
    }
    if(name==="avatar"){
      const u=i.options.getUser("user")||i.user;
      return i.reply(u.displayAvatarURL({size:1024}));
    }
    if(name==="user"){
      const u=i.options.getUser("user")||i.user;
      const m=await g.members.fetch(u.id);
      return i.reply({embeds:[emb(`User: ${u.tag}`,`ID: ${u.id}\nJoined: <t:${Math.floor(m.joinedTimestamp/1000)}:R>\nCreated: <t:${Math.floor(u.createdTimestamp/1000)}:R>`)]});
    }
    if(name==="server") return i.reply({embeds:[emb(g.name,`Members: **${g.memberCount}**\nOwner: <@${g.ownerId}>\nCreated: <t:${Math.floor(g.createdTimestamp/1000)}:R>`)]});
    if(name==="channel") return i.reply({embeds:[emb(`#${i.channel.name}`,`ID: ${i.channelId}\nType: ${i.channel.type}\nCreated: <t:${Math.floor(i.channel.createdTimestamp/1000)}:R>`)]});

    if(name==="announce"){
      const ch=i.options.getChannel("channel"), msg=i.options.getString("message");
      if(!ch.isTextBased()) return i.reply({content:"Choose a text channel.",ephemeral:true});
      await ch.send({embeds:[emb("📢 Announcement",msg)]});
      return i.reply({content:"Announcement sent.",ephemeral:true});
    }
    if(name==="pin"){
      const id=i.options.getString("message_id"), m=await i.channel.messages.fetch(id);
      await m.pin(); return i.reply({content:"📌 Message pinned.",ephemeral:true});
    }
    if(name==="poll"){
      const q=i.options.getString("question"),a=i.options.getString("option1"),b=i.options.getString("option2");
      const m=await i.reply({content:`📊 **${q}**\n1️⃣ ${a}\n2️⃣ ${b}`,fetchReply:true});
      await m.react("1️⃣");await m.react("2️⃣");return;
    }
    if(name==="kick"){
      const u=i.options.getUser("user"),reason=i.options.getString("reason")||"No reason";
      const m=await g.members.fetch(u.id);await m.kick(reason);return i.reply(`👢 Kicked **${u.tag}**.`);
    }
    if(name==="ban"){
      const u=i.options.getUser("user");
      const mins=i.options.getInteger("minutes");
      const reason=i.options.getString("reason")||"No reason provided";

      const duration=mins?`for **${mins} minutes**`:"**permanently**";
      const dm=await sendModerationDM(
        u,g,"🔨 You were banned",
        `You were banned from **${g.name}** ${duration}.

**Reason:** ${reason}
**Moderator:** ${i.user}`,
        0xED4245
      );

      await g.members.ban(u.id,{reason});

      if(mins){
        db.prepare(`INSERT OR REPLACE INTO temp_bans(guild_id,user_id,reason,moderator_id,unban_at) VALUES (?,?,?,?,?)`)
          .run(g.id,u.id,reason,uid,Date.now()+mins*60_000);
      }else{
        db.prepare(`DELETE FROM temp_bans WHERE guild_id=? AND user_id=?`).run(g.id,u.id);
      }

      return i.reply(`🔨 Banned **${u.tag}** ${mins?`for ${mins} min`:"permanently"}. DM: ${dm?"✅":"⚠️ could not deliver"}`);
    }

    if(name==="timeout"){
      const u=i.options.getUser("user"),mins=i.options.getInteger("minutes"),reason=i.options.getString("reason")||"No reason provided";
      const m=await g.members.fetch(u.id);

      const dm=await sendModerationDM(
        u,g,"⏳ You were timed out",
        `You were timed out in **${g.name}** for **${mins} minutes**.

**Reason:** ${reason}
**Moderator:** ${i.user}`,
        0xFEE75C
      );

      await m.timeout(mins*60_000,reason);
      return i.reply(`⏳ Timed out **${u.tag}** for ${mins} min. DM: ${dm?"✅":"⚠️ could not deliver"}`);
    }

    if(name==="untimeout"){
      const u=i.options.getUser("user");
      const m=await g.members.fetch(u.id);
      await m.timeout(null,`Timeout removed by ${i.user.tag}`);
      await sendModerationDM(u,g,"✅ Timeout removed",`Your timeout in **${g.name}** has been removed by ${i.user}.`,0x57F287);
      return i.reply(`✅ Timeout removed for **${u.tag}**.`);
    }

    if(name==="warn"){
      const u=i.options.getUser("user"),reason=i.options.getString("reason")||"No reason provided";
      db.prepare(`INSERT INTO warnings(guild_id,user_id,moderator_id,reason,created_at) VALUES (?,?,?,?,?)`).run(g.id,u.id,uid,reason,Date.now());

      const count=db.prepare(`SELECT COUNT(*) AS c FROM warnings WHERE guild_id=? AND user_id=?`).get(g.id,u.id).c;
      const dm=await sendModerationDM(
        u,g,"⚠️ You received a warning",
        `You received a warning in **${g.name}**.

**Reason:** ${reason}
**Moderator:** ${i.user}
**Total warnings:** ${count}`,
        0xFEE75C
      );

      return i.reply(`⚠️ Warned **${u.tag}**: ${reason} • Total: ${count} • DM: ${dm?"✅":"⚠️ could not deliver"}`);
    }

    if(name==="warnings"){
      const u=i.options.getUser("user");
      const rows=db.prepare(`SELECT * FROM warnings WHERE guild_id=? AND user_id=? ORDER BY id DESC LIMIT 10`).all(g.id,u.id);
      const text=rows.length
        ? rows.map(r=>`**#${r.id}** • <t:${Math.floor(r.created_at/1000)}:R>
${r.reason} — <@${r.moderator_id}>`).join("\n\n")
        : "No warnings.";
      return i.reply({embeds:[emb(`⚠️ Warnings • ${u.tag}`,text,0xFEE75C)],ephemeral:true});
    }
    if(name==="purge"){
      const n=i.options.getInteger("amount");await i.channel.bulkDelete(n,true);return i.reply({content:`🧹 Deleted up to ${n} messages.`,ephemeral:true});
    }

    if(name==="ticket"){
      const sub=i.options.getSubcommand();
      if(sub==="open"){
        const existing=db.prepare(`SELECT * FROM tickets WHERE guild_id=? AND user_id=? AND status='open'`).get(g.id,uid);
        if(existing) return i.reply({content:`You already have an open ticket: <#${existing.channel_id}>`,ephemeral:true});
        const ch=await g.channels.create({
          name:`ticket-${i.user.username}`.slice(0,90),
          type:ChannelType.GuildText,
          permissionOverwrites:[
            {id:g.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},
            {id:uid,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}
          ]
        });
        db.prepare(`INSERT INTO tickets(guild_id,channel_id,user_id,created_at) VALUES (?,?,?,?)`).run(g.id,ch.id,uid,Date.now());
        await ch.send(`🎫 Ticket opened by ${i.user}\nReason: ${i.options.getString("reason")||"No reason provided"}`);
        return i.reply({content:`Ticket created: ${ch}`,ephemeral:true});
      } else {
        const t=db.prepare(`SELECT * FROM tickets WHERE guild_id=? AND channel_id=? AND status='open'`).get(g.id,i.channelId);
        if(!t) return i.reply({content:"This is not an open NovaCore ticket.",ephemeral:true});
        db.prepare(`UPDATE tickets SET status='closed' WHERE id=?`).run(t.id);
        await i.reply("🔒 Closing ticket in 3 seconds...");
        setTimeout(()=>i.channel.delete().catch(()=>{}),3000);return;
      }
    }
    if(name==="giveaway"){
      const mins=i.options.getInteger("minutes"),prize=i.options.getString("prize");
      const m=await i.reply({content:`🎉 **GIVEAWAY**\nPrize: **${prize}**\nEnds <t:${Math.floor((Date.now()+mins*60000)/1000)}:R>\nReact 🎉 to enter!`,fetchReply:true});
      await m.react("🎉");return;
    }
    if(name==="setup-lfg-channel"){
      db.prepare(`INSERT OR REPLACE INTO config(guild_id,key,value) VALUES (?,?,?)`).run(g.id,`lfg:${i.channelId}`,"1");
      return i.reply({content:"🎮 This channel is now marked as LFG.",ephemeral:true});
    }
    if(name==="lfg"){
      const game=i.options.getString("game");
      const details=i.options.getString("details");
      const slots=i.options.getInteger("slots")||5;
      const useVoice=i.options.getBoolean("voice") ?? true;
      const role=g.roles.cache.find(r=>r.name.toLowerCase()===game.toLowerCase());

      if(!useVoice){
        return i.reply({
          content:role?`${role}`:undefined,
          embeds:[emb(`🎮 LFG • ${game}`,`${details}\n\nPosted by ${i.user}\nVoice room: **disabled**`,0x2ECC71)],
          allowedMentions:{roles:role?[role.id]:[]}
        });
      }

      const owner=await g.members.fetch(uid);
      const party=await createLfgParty(g,owner,game,details,slots,i.channel);
      const msg=await i.reply({
        content:role?`${role}`:undefined,
        embeds:[emb(`🎮 LFG • ${game}`,
`${details}

Host: ${i.user}
🔊 Voice: ${party.voice}
👥 Slots: **${slots}**

Press **Join Party**. HUB gives you access and moves you into the party voice room if you are already connected to voice.`,0x2ECC71)],
        components:[lfgPartyRow(party.id,uid,game)],
        allowedMentions:{roles:role?[role.id]:[]},
        fetchReply:true
      });
      db.prepare(`UPDATE lfg_parties SET message_id=? WHERE id=?`).run(msg.id,party.id);
      return;
    }

    if(name==="coin") return i.reply(`🪙 **${Math.random()<.5?"Heads":"Tails"}!**`);
    if(name==="fish"){
      const catchs=["🐟 Small fish","🐠 Tropical fish","🐡 Pufferfish","🦈 SHARK!","🥾 Old boot","💎 Treasure chest"];
      const result=random(catchs); const reward=result.includes("Treasure")?250:result.includes("SHARK")?100:20;
      addBalance(g.id,uid,reward); return i.reply(`🎣 ${result} · **+${reward} coins**`);
    }
    if(name==="blackjack"){
      const draw=()=>Math.floor(Math.random()*10)+2;
      const you=draw()+draw(),dealer=draw()+draw();
      const win=you<=21&&(dealer>21||you>dealer);
      if(win)addBalance(g.id,uid,75);
      return i.reply(`🃏 You: **${you}** · Dealer: **${dealer}**\n${win?"🏆 You win +75 coins!":"❌ Dealer wins."}`);
    }
    if(name==="meme") return i.reply(random(["When the bot finally deploys first try 😎","POV: someone says 'quick Discord fix' at 2am","404 motivation not found.","Me: one more command. Also me: 67 commands later."]));
    if(name==="character") return i.reply(`🔎 Character search placeholder for **${i.options.getString("name")}**. We can connect an anime/game API later.`);
    if(["hug","highfive","poke","pat","cuddle","kiss","slap"].includes(name)){
      const u=i.options.getUser("user"), verbs={hug:"🤗 hugs",highfive:"✋ high-fives",poke:"👉 pokes",pat:"🫳 pats",cuddle:"🫂 cuddles",kiss:"💋 kisses",slap:"👋 slaps"};
      return i.reply(`${i.user} ${verbs[name]} ${u}!`);
    }
    if(name==="item"){
      const sub=i.options.getSubcommand();
      if(sub==="shop") return i.reply({embeds:[emb("🛒 Item Shop","🎣 Golden Rod — 500 coins\n🎟️ XP Booster — 800 coins\n🎨 Profile Badge — 1,000 coins")]});
      return i.reply(`🎒 Item use placeholder: **${i.options.getString("item")}**`);
    }


    if(name==="party"){
      const sub=i.options.getSubcommand();
      const party=db.prepare(`SELECT * FROM lfg_parties WHERE guild_id=? AND owner_id=? AND status='open' ORDER BY id DESC LIMIT 1`).get(g.id,uid);
      if(!party) return i.reply({content:"You do not own an open LFG party.",ephemeral:true});

      if(sub==="close"){
        await closeLfgParty(g,party.id);
        return i.reply("🔒 Your LFG party and voice room were closed.");
      }

      const target=i.options.getUser("user");
      const member=await g.members.fetch(target.id);
      const vc=await g.channels.fetch(party.voice_channel_id).catch(()=>null);
      if(!vc) return i.reply({content:"Party voice channel no longer exists.",ephemeral:true});

      if(sub==="invite"){
        await vc.permissionOverwrites.edit(member.id,{ViewChannel:true,Connect:true,Speak:true});
        db.prepare(`INSERT OR IGNORE INTO lfg_party_members(party_id,user_id) VALUES (?,?)`).run(party.id,member.id);
        if(member.voice?.channelId) await member.voice.setChannel(vc).catch(()=>{});
        return i.reply(`✅ ${target} was invited to your party. Voice: ${vc}`);
      }

      if(sub==="kick"){
        if(target.id===uid) return i.reply({content:"Use `/party close` to close your own party.",ephemeral:true});
        db.prepare(`DELETE FROM lfg_party_members WHERE party_id=? AND user_id=?`).run(party.id,target.id);
        await vc.permissionOverwrites.delete(target.id).catch(()=>{});
        if(member.voice?.channelId===party.voice_channel_id) await member.voice.disconnect("Removed from LFG party").catch(()=>{});
        return i.reply(`👢 ${target} was removed from the party.`);
      }
    }

    if(name==="join"||name==="connect"){
      const vc=memberVoice(i);if(!vc)return i.reply({content:"Join a voice channel first.",ephemeral:true});
      const conn=joinVoiceChannel({channelId:vc.id,guildId:g.id,adapterCreator:g.voiceAdapterCreator,selfDeaf:true});
      const st=getOrCreatePlayer(g.id);conn.subscribe(st.player);
      return i.reply(`🔊 Connected to **${vc.name}**.`);
    }
    if(name==="leave"){
      const c=getVoiceConnection(g.id);
      const st=players.get(g.id);
      if(st?.current?.ff) try{st.current.ff.kill("SIGKILL");}catch{}
      if(st?.player) st.player.stop(true);
      players.delete(g.id);
      if(!c) return i.reply({content:"ℹ️ HUB is not connected to a voice channel.",ephemeral:true});
      c.destroy();
      return i.reply("👋 HUB left the voice channel.");
    }
    if(name==="play"){
      await i.deferReply();
      try{
        const result=await searchAndPlay(i,i.options.getString("song"));
        return i.editReply({embeds:[result.embed],components:result.components});
      }catch(e){
        return i.editReply(`❌ ${e.message}`);
      }
    }
    if(name==="playurl"){
      await i.deferReply();
      try{
        await connectToMemberVoice(i);
        const url=i.options.getString("url");
        const result=await playUrlInGuild(g,url,url);
        return i.editReply(result.queued?`📜 Added direct stream to queue: ${url}`:`🎵 Playing direct stream:\n${url}`);
      }catch(e){
        console.error("PLAYURL ERROR:",e);
        return i.editReply(`❌ ${e.message}`);
      }
    }
    if(name==="podcast"){
      const vc=memberVoice(i);if(!getVoiceConnection(g.id)){
        if(!vc)return i.reply({content:"Join voice first.",ephemeral:true});
        const c=joinVoiceChannel({channelId:vc.id,guildId:g.id,adapterCreator:g.voiceAdapterCreator,selfDeaf:true});
        c.subscribe(getOrCreatePlayer(g.id).player);
      }
      await i.deferReply();
      const feed=await parser.parseURL(i.options.getString("rss"));
      const ep=feed.items.find(x=>x.enclosure?.url);
      if(!ep)return i.editReply("No playable episode enclosure found.");
      playUrlInGuild(g,ep.enclosure.url,ep.title||"Podcast");
      return i.editReply(`🎙️ Playing **${ep.title||"latest episode"}**`);
    }
    if(["stop","skip"].includes(name)){
      const st=getOrCreatePlayer(g.id);st.player.stop(true);return i.reply("⏭️ Stopped/skipped.");
    }
    if(name==="pause"){getOrCreatePlayer(g.id).player.pause();return i.reply("⏸️ Paused.");}
    if(name==="resume"){getOrCreatePlayer(g.id).player.unpause();return i.reply("▶️ Resumed.");}
    if(name==="queue"){
      const st=getOrCreatePlayer(g.id);
      return i.reply(st.current?`🎵 Now playing: **${st.current.title}**`:"Queue is empty.");
    }


    if(name==="games"){
      return i.reply(gamesPanel());
    }

    if(name==="botinfo"){
      return i.reply({embeds:[botInfoEmbed(client)]});
    }

    if(name==="diagnostics"){
      const checks=[
        `Database: ✅ SQLite`,
        `Data directory: ${process.env.DATA_DIR||"data"}`,
        `FFmpeg: ${ffmpegPath?"✅":"❌"}`,
        `Guild configuration: ${g.id}`,
        `Welcome: ${getConfig(g.id,"welcome_channel")?"✅":"⚪"}`,
        `Level-up: ${getConfig(g.id,"levelup_channel")?"✅":"⚪"}`,
        `Music: ${getConfig(g.id,"music_channel")?"✅":"⚪"}`,
        `Tickets: ${getConfig(g.id,"tickets_panel_channel")?"✅":"⚪"}`
      ];
      return i.reply({embeds:[emb("🩺 NOVACORE DIAGNOSTICS",checks.join("\n"),0x5865F2)],ephemeral:true});
    }

    if(name==="autopilot"){
      const sub=i.options.getSubcommand();

      if(sub==="status"){
        return i.reply({embeds:[autopilotStatusEmbed(g)],ephemeral:true});
      }

      if(sub==="mode"){
        const mode=i.options.getString("mode");
        setAutoPilotMode(g.id,mode);
        return i.reply({content:`🤖 AutoPilot mode set to **${mode}**.`,ephemeral:true});
      }

      if(sub==="run"){
        await i.deferReply({ephemeral:true});
        const report=await runAutoPilot(g);

        const lines=[
          `🤖 **AutoPilot complete**`,
          `✅ Configured: **${report.configured.length}**`,
          `🔧 Repaired: **${report.repaired.length}**`,
          `⚪ Skipped: **${report.skipped.length}**`,
          `❌ Failed: **${report.failed.length}**`
        ];

        if(report.configured.length) lines.push(`\n**Configured**\n${report.configured.slice(0,12).map(x=>`• ${x}`).join("\n")}`);
        if(report.repaired.length) lines.push(`\n**Repaired**\n${report.repaired.slice(0,12).map(x=>`• ${x}`).join("\n")}`);
        if(report.failed.length) lines.push(`\n**Failed**\n${report.failed.slice(0,8).map(x=>`• ${x}`).join("\n")}`);

        return i.editReply(lines.join("\n").slice(0,1900));
      }
    }

    if(name==="setup"){
      const raw=i.options.getString("type");
      const type=normalizeSetupType(raw);
      const target=i.options.getChannel("channel") || i.channel;
      if(!type) return i.reply({content:`❌ Unknown setup type: **${raw}**. Use \`/setup-list\`.`,ephemeral:true});
      await i.deferReply({ephemeral:true});
      try{
        await runStableSetup(g,type,target);
        return i.editReply(`✅ **${type}** setup completed in ${target}.`);
      }catch(e){
        console.error(`SETUP ${type} ERROR:`,e);
        return i.editReply(`❌ Setup failed: **${e.message}**`);
      }
    }

    if(name==="setup-list"){
      return i.reply({embeds:[setupListEmbed()],ephemeral:true});
    }

    if(name==="setup-all"){
      await i.deferReply({ephemeral:true});
      const channels=[...g.channels.cache.values()].filter(ch=>ch.isTextBased?.() && !ch.isThread?.());
      const configured=[];
      const skipped=[];
      const failed=[];

      for(const ch of channels){
        const type=detectSetupType(ch);
        if(!type){ skipped.push(ch.name); continue; }
        try{
          await runStableSetup(g,type,ch);
          configured.push(`${ch.name} → ${type}`);
        }catch(e){
          failed.push(`${ch.name}: ${e.message}`);
        }
      }

      const summary=[
        `✅ Configured **${configured.length}** channels.`,
        configured.slice(0,25).map(x=>`• ${x}`).join("\\n"),
        skipped.length?`\\nℹ️ Skipped **${skipped.length}** unrecognized channels.`:"",
        failed.length?`\\n❌ Failed:\\n${failed.slice(0,10).join("\\n")}`:""
      ].filter(Boolean).join("\\n");

      return i.editReply(summary.slice(0,1900));
    }

    if(name==="roles-panel"){
      await postRolesPanel(i.channel,g);
      setConfig(g.id,"roles_channel",i.channelId);
      return i.reply({content:"✅ Role selector posted.",ephemeral:true});
    }

    if(name==="leaderboard-live"){
      await postLiveLeaderboard(i.channel,g);
      return i.reply({content:"✅ Live leaderboard is now active here.",ephemeral:true});
    }

    if(name==="lfg-hub"){
      await postLfgHub(i.channel);
      return i.reply({content:"✅ LFG Hub posted.",ephemeral:true});
    }

    if(name==="welcome-test"){
      const e=emb(`👋 Welcome to ${g.name}!`,
`${i.user}, this is the preview of the automatic welcome message.\n\n🎮 Choose your game roles\n🤖 Use \`/help\`\n🔎 Use the LFG Hub to find teammates.`,0x57F287)
        .setThumbnail(i.user.displayAvatarURL({size:256}));
      return i.reply({embeds:[e]});
    }

    if(name==="shop-role"){
      const sub=i.options.getSubcommand(), role=i.options.getRole("role");
      if(sub==="add"){
        const price=i.options.getInteger("price");
        db.prepare(`INSERT OR REPLACE INTO shop_roles(guild_id,role_id,price) VALUES (?,?,?)`).run(g.id,role.id,price);
        return i.reply({content:`🛒 ${role} added to shop for **${price} coins**.`,ephemeral:true});
      }
      db.prepare(`DELETE FROM shop_roles WHERE guild_id=? AND role_id=?`).run(g.id,role.id);
      return i.reply({content:`🗑️ ${role} removed from shop.`,ephemeral:true});
    }

    if(name==="shop"){
      const sub=i.options.getSubcommand();
      if(sub==="show"){
        const rows=db.prepare(`SELECT * FROM shop_roles WHERE guild_id=? ORDER BY price`).all(g.id);
        const body=rows.length?rows.map(r=>`<@&${r.role_id}> — **${r.price} coins**`).join("\n"):"No roles are in the shop yet.\nStaff: `/shop-role add`";
        return i.reply({embeds:[emb("🛒 NOVACORE ROLE SHOP",body,0xF39C12)]});
      }
      const role=i.options.getRole("role");
      const row=db.prepare(`SELECT * FROM shop_roles WHERE guild_id=? AND role_id=?`).get(g.id,role.id);
      if(!row)return i.reply({content:"That role is not in the shop.",ephemeral:true});
      const u=ensureUser(g.id,uid);
      if(u.balance<row.price)return i.reply({content:`❌ You need **${row.price} coins**, but have ${u.balance}.`,ephemeral:true});
      const member=await g.members.fetch(uid);
      await member.roles.add(role);
      db.prepare(`UPDATE users SET balance=balance-? WHERE guild_id=? AND user_id=?`).run(row.price,g.id,uid);
      return i.reply(`🛍️ ${i.user} bought ${role} for **${row.price} coins**!`);
    }






    if(name==="panel"){
      const type=i.options.getString("type");
      if(type==="tickets") await i.channel.send(proTicketPanel());
      else if(type==="music") await i.channel.send(musicPanel());
      else if(type==="suggestions"){setConfig(g.id,"suggestions_channel",i.channelId);await i.channel.send(suggestionPanel());}
      else if(type==="levels"){setConfig(g.id,"levelup_channel",i.channelId);await i.channel.send(levelPanel());}
      else if(type==="media") await i.channel.send(mediaPanel());
      else if(type==="watchparty") await i.channel.send(watchpartyPanel());
      else if(type==="streams") await i.channel.send(streamGuidePanel());
      else if(type==="tasks"){setConfig(g.id,"team_tasks_channel",i.channelId);await i.channel.send(teamTaskPanel());}
      else if(type==="welcome") await i.channel.send(welcomePanel(g));
      else if(type==="commands") await i.channel.send(commandCenterPanel());
      else if(type==="birthday"){setConfig(g.id,"birthday_channel",i.channelId);await i.channel.send(birthdayPanel());}
      else if(type==="counting"){setConfig(g.id,"counting_channel",i.channelId);db.prepare(`INSERT OR REPLACE INTO counting(guild_id,channel_id,current_number,last_user_id) VALUES (?,?,0,NULL)`).run(g.id,i.channelId);await i.channel.send(countingPanel());}
      else if(type==="starboard"){setConfig(g.id,"starboard_channel",i.channelId);await i.channel.send(starboardPanel());}
      return i.reply({content:`✅ **${type}** button panel posted.`,ephemeral:true});
    }

    if(name==="setup-community"){
      const sub=i.options.getSubcommand();
      if(sub==="qotd"){ setConfig(g.id,"qotd_channel",i.channelId); await createQotdPost(i.channel); return i.reply({content:"✅ QOTD channel configured.",ephemeral:true}); }
      if(sub==="quiz"){ setConfig(g.id,"quiz_channel",i.channelId); await createQuizPost(i.channel); return i.reply({content:"✅ Quiz channel configured.",ephemeral:true}); }
      if(sub==="media-review"){ setConfig(g.id,"media_review_channel",i.channelId); await i.channel.send({embeds:[emb("🛡️ MEDIA APPROVAL LOG",`Submissions made with \`/send in\` appear here for staff approval.`,0x95A5A6)]}); return i.reply({content:"✅ Media review channel configured.",ephemeral:true}); }
      if(sub==="team-tasks"){ setConfig(g.id,"team_tasks_channel",i.channelId); await i.channel.send(teamTaskPanel()); return i.reply({content:"✅ Team task board posted.",ephemeral:true}); }
      if(sub==="gaming-news"){ setConfig(g.id,"gaming_news_channel",i.channelId); await i.channel.send({embeds:[emb("🎮 GAMING NEWS",`HUB checks for **larger gaming stories** such as major announcements, launches, delays, acquisitions, showcases and shutdowns.\n\nUse \`/gaming-news check\` to check immediately.`,0x2ECC71)]}); return i.reply({content:"✅ Gaming-news channel configured.",ephemeral:true}); }
      if(sub==="streams"){ setConfig(g.id,"streams_channel",i.channelId); await i.channel.send(streamGuidePanel()); return i.reply({content:"✅ Stream/video channel configured.",ephemeral:true}); }
      if(sub==="welcome-panel"){ await i.channel.send(welcomePanel(g)); return i.reply({content:"✅ Welcome panel posted.",ephemeral:true}); }
      if(sub==="suggestions-panel"){ setConfig(g.id,"suggestions_channel",i.channelId); await i.channel.send(suggestionPanel()); return i.reply({content:"✅ Suggestion panel posted.",ephemeral:true}); }
      if(sub==="tickets-pro"){ await i.channel.send(proTicketPanel()); return i.reply({content:"✅ Upgraded Help Center posted.",ephemeral:true}); }
    }

    if(name==="unban"){
      const id=i.options.getString("user_id");
      const reason=i.options.getString("reason")||`Unbanned by ${i.user.tag}`;
      const ban=await g.bans.fetch(id).catch(()=>null);
      if(!ban) return i.reply({content:"❌ That user is not currently banned.",ephemeral:true});
      await g.members.unban(id,reason);
      db.prepare(`DELETE FROM temp_bans WHERE guild_id=? AND user_id=?`).run(g.id,id);
      await sendModerationDM(ban.user,g,"✅ You were unbanned",`You have been unbanned from **${g.name}**.

**Reason:** ${reason}`,0x57F287);
      return i.reply(`✅ Unbanned **${ban.user.tag}**.`);
    }

    if(name==="blacklist"){
      const sub=i.options.getSubcommand();
      if(sub==="list"){
        const rows=db.prepare(`SELECT * FROM blacklist WHERE guild_id=? ORDER BY created_at DESC`).all(g.id);
        return i.reply({embeds:[emb("⛔ HUB Blacklist",rows.map(r=>`<@${r.user_id}> — ${r.reason||"No reason"}`).join("\n")||"Blacklist is empty.")]});
      }
      if(sub==="add"){
        const u=i.options.getUser("user"),reason=i.options.getString("reason");
        db.prepare(`INSERT OR REPLACE INTO blacklist(guild_id,user_id,reason,added_by,created_at) VALUES (?,?,?,?,?)`).run(g.id,u.id,reason,uid,Date.now());
        return i.reply(`⛔ ${u} has been blacklisted from HUB.`);
      }
      const id=i.options.getString("user_id");
      db.prepare(`DELETE FROM blacklist WHERE guild_id=? AND user_id=?`).run(g.id,id);
      return i.reply(`✅ Removed **${id}** from the HUB blacklist.`);
    }

    if(name==="send"){
      const target=i.options.getChannel("channel");
      const text=i.options.getString("text")||"";
      const file=i.options.getAttachment("file");
      if(!text && !file) return i.reply({content:"Add text or a file.",ephemeral:true});
      const reviewId=getConfig(g.id,"media_review_channel");
      const review=reviewId?await g.channels.fetch(reviewId).catch(()=>null):null;
      if(!review?.isTextBased()) return i.reply({content:"Staff must configure a review channel with `/setup-community media-review` first.",ephemeral:true});
      const result=db.prepare(`INSERT INTO media_submissions(guild_id,user_id,target_channel_id,review_channel_id,text,attachment_url,attachment_name,status,created_at) VALUES (?,?,?,?,?,?,?,'pending',?)`)
        .run(g.id,uid,target.id,review.id,text,file?.url||null,file?.name||null,Date.now());
      const id=result.lastInsertRowid;
      const buttons=new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`media_approve:${id}`).setLabel("Approve").setEmoji("✅").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`media_deny:${id}`).setLabel("Deny").setEmoji("❌").setStyle(ButtonStyle.Danger)
      );
      const desc=`**From:** ${i.user}\n**Target:** ${target}\n${text?`**Text:** ${text}\n`:""}${file?`**File:** ${file.name}`:""}`;
      const msg=await review.send({embeds:[emb(`📥 MEDIA SUBMISSION #${id}`,desc,0xF39C12)],components:[buttons]});
      db.prepare(`UPDATE media_submissions SET review_message_id=? WHERE id=?`).run(msg.id,id);
      return i.reply({content:"✅ Sent to staff for approval.",ephemeral:true});
    }

    if(name==="qotd"){
      const sub=i.options.getSubcommand();
      if(sub==="post"){
        const id=getConfig(g.id,"qotd_channel")||i.channelId;
        const ch=await g.channels.fetch(id);
        await createQotdPost(ch);
        return i.reply({content:"✅ QOTD posted.",ephemeral:true});
      }
      const answer=i.options.getString("answer");
      const id=getConfig(g.id,"qotd_channel")||i.channelId;
      const ch=await g.channels.fetch(id);
      await ch.send({embeds:[emb("💬 QOTD Answer",`${answer}\n\n— ${i.user}`,0x9B59B6)]});
      return i.reply({content:"✅ Answer posted.",ephemeral:true});
    }

    if(name==="quiz"){
      const id=getConfig(g.id,"quiz_channel")||i.channelId;
      const ch=await g.channels.fetch(id);
      await createQuizPost(ch);
      return i.reply({content:"✅ Quiz posted.",ephemeral:true});
    }

    if(name==="task"){
      const sub=i.options.getSubcommand();
      if(sub==="list"){
        const rows=db.prepare(`SELECT * FROM team_tasks WHERE guild_id=? AND status='open' ORDER BY id DESC LIMIT 20`).all(g.id);
        const text=rows.map(r=>`**#${r.id}** ${r.title}${r.assigned_user_id?` → <@${r.assigned_user_id}>`:""}${r.details?`\n${r.details}`:""}`).join("\n\n")||"No open tasks.";
        return i.reply({embeds:[emb("📋 Open Team Tasks",text,0x5865F2)]});
      }
      if(!i.member.permissions.has(PermissionFlagsBits.ManageGuild)) return i.reply({content:"Team/staff only.",ephemeral:true});
      if(sub==="add"){
        const title=i.options.getString("title"),details=i.options.getString("details"),u=i.options.getUser("user");
        const r=db.prepare(`INSERT INTO team_tasks(guild_id,title,details,assigned_user_id,created_by,status,created_at) VALUES (?,?,?,?,?,'open',?)`).run(g.id,title,details,u?.id||null,uid,Date.now());
        const chId=getConfig(g.id,"team_tasks_channel");
        const ch=chId?await g.channels.fetch(chId).catch(()=>null):null;
        if(ch?.isTextBased()) await ch.send({embeds:[emb(`📌 NEW TEAM TASK #${r.lastInsertRowid}`,`**${title}**${details?`\n${details}`:""}${u?`\n\nAssigned to ${u}`:""}`,0x5865F2)]});
        return i.reply(`✅ Task #${r.lastInsertRowid} created.`);
      }
      const id=i.options.getInteger("id");
      if(sub==="done"){
        db.prepare(`UPDATE team_tasks SET status='done',completed_at=? WHERE guild_id=? AND id=?`).run(Date.now(),g.id,id);
        return i.reply(`✅ Task #${id} completed.`);
      }
      db.prepare(`DELETE FROM team_tasks WHERE guild_id=? AND id=?`).run(g.id,id);
      return i.reply(`🗑️ Task #${id} removed.`);
    }

    if(name==="stream"){
      const title=i.options.getString("title"),url=i.options.getString("url"),platform=i.options.getString("platform");
      const configured=getConfig(g.id,"streams_channel");
      const ch=configured?await g.channels.fetch(configured).catch(()=>null):i.channel;
      if(!ch?.isTextBased()) return i.reply({content:"Stream channel unavailable.",ephemeral:true});
      const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel(`Open ${platform}`).setURL(url).setStyle(ButtonStyle.Link));
      await ch.send({embeds:[emb(`🔴 ${platform.toUpperCase()} • LIVE / VIDEO`, `**${title}**\n\nShared by ${i.user}`,0xE74C3C)],components:[row]});
      return i.reply({content:`✅ Posted in ${ch}.`,ephemeral:true});
    }

    if(name==="level-test"){
      const id=getConfig(g.id,"levelup_channel");
      const ch=id?await g.channels.fetch(id).catch(()=>null):null;
      if(!ch?.isTextBased()) return i.reply({content:"Run `/setup levelup` in the level-up channel first.",ephemeral:true});
      await ch.send(`⚡ ${i.user}, you reached **Level 10**! 🎉 *(test message)*`);
      return i.reply({content:"✅ Level-up test sent.",ephemeral:true});
    }

    if(name==="gaming-news"){
      await i.deferReply({ephemeral:true});
      const n=await postMajorGamingNews(g);
      return i.editReply(`✅ Gaming-news check finished. Posted **${n}** new major stor${n===1?"y":"ies"}.`);
    }

    if(name==="levelup-channel"){
      setConfig(g.id,"levelup_channel",i.channelId);
      return i.reply({content:`✅ Level-up announcements will be posted in ${i.channel}.`,ephemeral:true});
    }

    if(name==="partnership"){
      const server=i.options.getString("server"),details=i.options.getString("details");
      const result=await createTypedTicket(i,"partnership",`**Server:** ${server}\n**Proposal:** ${details}`);
      if(result.existing) return i.reply({content:`You already have an open ticket: <#${result.existing.channel_id}>`,ephemeral:true});
      return i.reply({content:`🤝 Partnership application created: ${result.channel}`,ephemeral:true});
    }

    if(name==="watchparty"){
      const sub=i.options.getSubcommand();
      if(sub==="end") return i.reply("🍿 Watchparty ended.");
      const title=i.options.getString("title");
      const file=i.options.getAttachment("file");
      const link=i.options.getString("link");
      const voice=i.options.getBoolean("voice")||false;
      let voiceCh=null;
      if(voice){
        voiceCh=await g.channels.create({name:`🍿 ${title}`.slice(0,90),type:ChannelType.GuildVoice});
      }
      const desc=[
        `Hosted by ${i.user}`,
        voiceCh?`Voice room: ${voiceCh}`:null,
        link?`Watch link: ${link}`:null,
        file?`Attached media: **${file.name}**`:null,
        "",
        "Only share media you have permission to share."
      ].filter(Boolean).join("\n");
      const payload={embeds:[emb(`🍿 WATCHPARTY • ${title}`,desc,0xE91E63)]};
      if(file) payload.files=[file.url];
      return i.reply(payload);
    }

    if(name==="verify-panel"){
      await postVerifyPanel(i.channel,g);
      return i.reply({content:"✅ Verification panel posted.",ephemeral:true});
    }

    if(name==="autorole"){
      const sub=i.options.getSubcommand();
      if(sub==="list"){
        const rows=db.prepare(`SELECT * FROM autoroles WHERE guild_id=?`).all(g.id);
        return i.reply({embeds:[emb("🎭 Automatic Roles",rows.map(r=>`<@&${r.role_id}>`).join("\n")||"No autoroles configured.")]});
      }
      const role=i.options.getRole("role");
      if(sub==="add"){
        db.prepare(`INSERT OR IGNORE INTO autoroles(guild_id,role_id) VALUES (?,?)`).run(g.id,role.id);
        return i.reply({content:`✅ ${role} will be added to new members.`,ephemeral:true});
      }
      db.prepare(`DELETE FROM autoroles WHERE guild_id=? AND role_id=?`).run(g.id,role.id);
      return i.reply({content:`🗑️ ${role} removed from autoroles.`,ephemeral:true});
    }

    if(name==="tempvoice"){
      const lobby=await createTempVoiceSystem(g);
      return i.reply({content:`✅ Temporary voice system created: ${lobby}`,ephemeral:true});
    }

    if(name==="starboard"){
      const stars=i.options.getInteger("stars");
      setConfig(g.id,"starboard_threshold",stars);
      return i.reply({content:`⭐ Starboard threshold set to **${stars}** stars.`,ephemeral:true});
    }

    if(name==="server-counters"){
      const c=await createServerCounters(g);
      return i.reply({content:`✅ Live counters created: ${c.members} ${c.online} ${c.voice}`,ephemeral:true});
    }

    if(name==="ticket-panel"){
      await i.channel.send(proTicketPanel());
      return i.reply({content:"✅ Interactive ticket panel posted.",ephemeral:true});
    }

    if(name==="birthday-check"){
      const n=await birthdayCheck(g);
      return i.reply({content:`🎂 Birthday check complete. Announcements sent: **${n}**.`,ephemeral:true});
    }

    if(name==="giveaway2"){
      const sub=i.options.getSubcommand();
      if(sub==="start"){
        const mins=i.options.getInteger("minutes"),prize=i.options.getString("prize");
        const ends=Date.now()+mins*60_000;
        const msg=await i.reply({content:`🎉 **GIVEAWAY**\\nPrize: **${prize}**\\nEnds <t:${Math.floor(ends/1000)}:R>\\nReact with 🎉 to enter!`,fetchReply:true});
        await msg.react("🎉");
        db.prepare(`INSERT OR REPLACE INTO giveaways(guild_id,channel_id,message_id,prize,ends_at,ended) VALUES (?,?,?,?,?,0)`)
          .run(g.id,i.channelId,msg.id,prize,ends);
        return;
      }
      const id=i.options.getString("message_id");
      const msg=await i.channel.messages.fetch(id).catch(()=>null);
      if(!msg) return i.reply({content:"Giveaway message not found in this channel.",ephemeral:true});
      const r=msg.reactions.cache.get("🎉");
      if(!r) return i.reply({content:"No entrants found.",ephemeral:true});
      const users=(await r.users.fetch()).filter(u=>!u.bot);
      if(!users.size) return i.reply({content:"No entrants found.",ephemeral:true});
      const winner=users.random();
      return i.reply(`🎉 Reroll winner: ${winner}!`);
    }

    if(name==="server-panel") return i.reply({embeds:[serverPanelEmbed(g)]});

    if(name==="rules") return i.reply({embeds:[rulesEmbed(g)],ephemeral:true});

    if(name==="serverstats"){
      const text=`👥 Members: **${g.memberCount}**
💬 Channels: **${g.channels.cache.size}**
🎭 Roles: **${g.roles.cache.size}**
⚡ HUB latency: **${client.ws.ping}ms**
📅 Server created: <t:${Math.floor(g.createdTimestamp/1000)}:R>`;
      return i.reply({embeds:[emb(`📊 ${g.name} Server Stats`,text,0x3498DB)]});
    }

    if(name==="suggestion"){
      const channelId=getConfig(g.id,"suggestions_channel");
      if(!channelId)return i.reply({content:"Suggestions are not configured. Staff can run `/setup suggestions` in a channel.",ephemeral:true});
      const ch=await g.channels.fetch(channelId).catch(()=>null);
      if(!ch?.isTextBased())return i.reply({content:"Suggestion channel is unavailable.",ephemeral:true});
      const text=i.options.getString("text");
      const controls=new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("suggest_accept").setLabel("Accept").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("suggest_planned").setLabel("Planned").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("suggest_deny").setLabel("Deny").setStyle(ButtonStyle.Danger)
      );
      const msg=await ch.send({embeds:[emb("💡 New Suggestion",`${text}\n\nSubmitted by ${i.user}`,0x3498DB)],components:[controls]});
      await msg.react("👍"); await msg.react("👎");
      return i.reply({content:`✅ Suggestion posted: ${msg.url}`,ephemeral:true});
    }

    if(name==="coins"){
      const sub=i.options.getSubcommand(),user=i.options.getUser("user"),amount=i.options.getInteger("amount");
      ensureUser(g.id,user.id);
      if(sub==="add") db.prepare(`UPDATE users SET balance=balance+? WHERE guild_id=? AND user_id=?`).run(amount,g.id,user.id);
      else db.prepare(`UPDATE users SET balance=MAX(0,balance-?) WHERE guild_id=? AND user_id=?`).run(amount,g.id,user.id);
      return i.reply({content:`💰 Updated ${user}'s balance.`,ephemeral:true});
    }

    if(name==="level-role"){
      const sub=i.options.getSubcommand();
      if(sub==="list"){
        const rows=db.prepare(`SELECT * FROM level_roles WHERE guild_id=? ORDER BY level`).all(g.id);
        return i.reply({embeds:[emb("🏅 Level Reward Roles",rows.map(r=>`Level **${r.level}** → <@&${r.role_id}>`).join("\n")||"No level rewards configured.")]});
      }
      const level=i.options.getInteger("level");
      if(sub==="add"){
        const role=i.options.getRole("role");
        db.prepare(`INSERT OR REPLACE INTO level_roles(guild_id,level,role_id) VALUES (?,?,?)`).run(g.id,level,role.id);
        return i.reply({content:`✅ Level **${level}** now rewards ${role}.`,ephemeral:true});
      }
      db.prepare(`DELETE FROM level_roles WHERE guild_id=? AND level=?`).run(g.id,level);
      return i.reply({content:`🗑️ Level ${level} reward removed.`,ephemeral:true});
    }

    if(name==="ping") return i.reply(`🏓 Pong! WebSocket latency: **${client.ws.ping}ms**`);

    if(name==="playing"){
      const st=getOrCreatePlayer(g.id);
      return i.reply(st.current?`🎵 Currently playing: **${st.current.title}**\\n${st.current.url}`:"Nothing is playing.");
    }
    if(name==="shuffle"){
      const st=getOrCreatePlayer(g.id);
      for(let x=st.queue.length-1;x>0;x--){const y=Math.floor(Math.random()*(x+1));[st.queue[x],st.queue[y]]=[st.queue[y],st.queue[x]];}
      return i.reply("🔀 Queue shuffled.");
    }
    if(name==="rewind"||name==="seek"){
      return i.reply({content:"⏱️ Seek/Rewind is visible in the preview build. Full seek support comes with the v0.3 audio engine.",ephemeral:true});
    }
    if(name==="radio"){
      const sub=i.options.getSubcommand();
      if(sub==="status"){
        const st=getOrCreatePlayer(g.id);
        return i.reply(st.current?`📻 Current stream: **${st.current.title}**\\n${st.current.url}`:"📻 No radio/audio stream is active.");
      }
      const vc=memberVoice(i);
      if(!getVoiceConnection(g.id)){
        if(!vc)return i.reply({content:"Join a voice channel first.",ephemeral:true});
        const c=joinVoiceChannel({channelId:vc.id,guildId:g.id,adapterCreator:g.voiceAdapterCreator,selfDeaf:true});
        c.subscribe(getOrCreatePlayer(g.id).player);
      }
      const url=i.options.getString("url");
      await i.deferReply(); playUrlInGuild(g,url,"Radio stream"); return i.editReply(`📻 Playing radio stream:\\n${url}`);
    }
    if(name==="playlists"){
      const sub=i.options.getSubcommand();
      if(sub==="create"){
        const n=i.options.getString("name");
        db.prepare(`INSERT OR IGNORE INTO playlists(guild_id,user_id,name) VALUES (?,?,?)`).run(g.id,uid,n);
        return i.reply(`🎵 Playlist **${n}** created.`);
      }
      if(sub==="delete"){
        const n=i.options.getString("name");
        db.prepare(`DELETE FROM playlists WHERE guild_id=? AND user_id=? AND name=?`).run(g.id,uid,n);
        return i.reply(`🗑️ Playlist **${n}** deleted.`);
      }
      if(sub==="show"){
        const rows=db.prepare(`SELECT p.name, COUNT(t.id) count FROM playlists p LEFT JOIN playlist_tracks t ON t.playlist_id=p.id WHERE p.guild_id=? AND p.user_id=? GROUP BY p.id ORDER BY p.name`).all(g.id,uid);
        return i.reply({embeds:[emb("🎶 Your Playlists",rows.map(r=>`**${r.name}** — ${r.count} tracks`).join("\\n")||"No playlists yet.")]});
      }
      if(sub==="add"){
        const n=i.options.getString("playlist"),url=i.options.getString("url");
        const pl=db.prepare(`SELECT * FROM playlists WHERE guild_id=? AND user_id=? AND name=?`).get(g.id,uid,n);
        if(!pl)return i.reply({content:"Playlist not found.",ephemeral:true});
        db.prepare(`INSERT INTO playlist_tracks(playlist_id,url,title) VALUES (?,?,?)`).run(pl.id,url,url);
        return i.reply(`➕ Added URL to **${n}**.`);
      }
      if(sub==="play"){
        const n=i.options.getString("name");
        const pl=db.prepare(`SELECT * FROM playlists WHERE guild_id=? AND user_id=? AND name=?`).get(g.id,uid,n);
        if(!pl)return i.reply({content:"Playlist not found.",ephemeral:true});
        const tracks=db.prepare(`SELECT * FROM playlist_tracks WHERE playlist_id=? ORDER BY id`).all(pl.id);
        if(!tracks.length)return i.reply({content:"Playlist is empty.",ephemeral:true});
        return i.reply({content:`▶️ Playlist **${n}** contains ${tracks.length} direct audio URL(s). Full sequential queue playback comes in v0.3.`,ephemeral:true});
      }
    }
    if(name==="role"){
      const r=i.options.getRole("role");
      return i.reply({embeds:[emb(`Role: ${r.name}`,`ID: ${r.id}\\nMembers: ${r.members.size}\\nColor: ${r.hexColor}\\nPosition: ${r.position}`)]});
    }
    if(name==="invite"){
      return i.reply({content:`🔗 Invite lookup preview for **${i.options.getString("code")}**. Full invite tracking comes in the next build.`,ephemeral:true});
    }
    if(name==="invites"){
      const u=i.options.getUser("user")||i.user;
      return i.reply({content:`📨 Invite tracking preview for **${u.tag}**. We can add joins-per-invite and inviter leaderboard next.`,ephemeral:true});
    }
    if(name==="reddit"){
      return i.reply({content:`🌐 Reddit ${i.options.getSubcommand()} lookup is visible in the preview build. We'll connect the real API after you decide you want it.`,ephemeral:true});
    }
    if(name==="youtube"){
      const sub=i.options.getSubcommand(),query=i.options.getString("query");
      if(/^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(query)){
        await i.deferReply();
        try{
          const res=await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(query)}&format=json`);
          if(!res.ok) throw new Error("YouTube could not read this public URL.");
          const d=await res.json();
          const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel("Open YouTube").setURL(query).setStyle(ButtonStyle.Link));
          return i.editReply({embeds:[emb("📺 YouTube",`**${d.title||"Video"}**\nBy **${d.author_name||"Unknown"}**\n\n${query}`,0xFF0000)],components:[row]});
        }catch(e){ return i.editReply(`❌ ${e.message}`); }
      }
      return i.reply({content:`📺 For reliable lookup without an API key, paste a direct YouTube URL into the **query** field. Search-by-name still needs a YouTube API key.`,ephemeral:true});
    }
    if(name==="8ball"){
      const answers=["Yes.","No.","Definitely.","Probably.","Ask again later.","Very unlikely.","Signs point to yes.","Absolutely not."];
      return i.reply(`🎱 **${i.options.getString("question")}**\\n${random(answers)}`);
    }
    if(name==="gif"){
      return i.reply({content:`🖼️ GIF search preview: **${i.options.getString("query")}**. We can connect Tenor/Giphy later.`,ephemeral:true});
    }

    if(name==="say"){
      const text=i.options.getString("text");await i.channel.send(text);return i.reply({content:"Sent.",ephemeral:true});
    }

    return i.reply({content:"Command exists but handler is not implemented yet.",ephemeral:true});
  }catch(err){
    console.error(err);
    const msg={content:`❌ ${err.message||"Something went wrong."}`,ephemeral:true};
    if(i.deferred||i.replied) return i.followUp(msg).catch(()=>{});
    return i.reply(msg).catch(()=>{});
  }
});




// AUTOPILOT HEALTH CHECK
setInterval(async()=>{
  for(const guild of client.guilds.cache.values()){
    try{
      const row=ensureAutoPilotRow(guild.id);
      if(row.mode!=="automatic") continue;

      // Re-run only as a repair pass; existing valid channel configs are left alone.
      const report=await runAutoPilot(guild,{repairOnly:true});

      if(report.repaired.length || report.failed.length){
        console.log(`AutoPilot health ${guild.id}: repaired=${report.repaired.length}, failed=${report.failed.length}`);
      }
    }catch(e){
      console.error(`AUTOPILOT HEALTH ERROR [${guild.id}]:`,e.message);
    }
  }
},30*60*1000);

// TEMP BAN SCHEDULER
setInterval(async()=>{
  const due=db.prepare(`SELECT * FROM temp_bans WHERE unban_at<=?`).all(Date.now());
  for(const row of due){
    const guild=client.guilds.cache.get(row.guild_id);
    if(!guild) continue;
    try{
      const ban=await guild.bans.fetch(row.user_id).catch(()=>null);
      if(ban){
        await guild.members.unban(row.user_id,"Temporary ban expired");
        await sendModerationDM(ban.user,guild,"✅ Temporary ban expired",`Your temporary ban from **${guild.name}** has expired.`,0x57F287);
      }
      db.prepare(`DELETE FROM temp_bans WHERE guild_id=? AND user_id=?`).run(row.guild_id,row.user_id);
    }catch(e){
      console.error("TEMP BAN ERROR:",e.message);
    }
  }
},30_000);

setInterval(async()=>{
  const now=new Date();
  for(const guild of client.guilds.cache.values()){
    try{
      // Major gaming news: hourly
      await postMajorGamingNews(guild);

      // QOTD once per day around 09:00 local server process time
      const day=now.toISOString().slice(0,10);
      if(now.getHours()===9 && getConfig(guild.id,"qotd_channel") && getConfig(guild.id,"qotd_last")!==day){
        const ch=await guild.channels.fetch(getConfig(guild.id,"qotd_channel")).catch(()=>null);
        if(ch?.isTextBased()){ await createQotdPost(ch); setConfig(guild.id,"qotd_last",day); }
      }

      // Quiz once per day around 17:00
      if(now.getHours()===17 && getConfig(guild.id,"quiz_channel") && getConfig(guild.id,"quiz_last")!==day){
        const ch=await guild.channels.fetch(getConfig(guild.id,"quiz_channel")).catch(()=>null);
        if(ch?.isTextBased()){ await createQuizPost(ch); setConfig(guild.id,"quiz_last",day); }
      }
    }catch(e){ console.error("Community scheduler:",e.message); }
  }
},60*60*1000);


process.on("unhandledRejection",err=>console.error("UNHANDLED REJECTION:",err));
process.on("uncaughtException",err=>console.error("UNCAUGHT EXCEPTION:",err));

client.login(process.env.DISCORD_TOKEN)
  .catch(err=>{
    console.error("Discord login failed:",err);
    process.exitCode=1;
  });
