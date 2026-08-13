import {
  SlashCommandBuilder,
  PermissionFlagsBits
} from "discord.js";

const userOpt = c => c.addUserOption(o=>o.setName("user").setDescription("User").setRequired(true));
const reasonOpt = c => c.addStringOption(o=>o.setName("reason").setDescription("Reason"));

export const commands = [
  new SlashCommandBuilder().setName("help").setDescription("Show NovaCore help"),
  new SlashCommandBuilder().setName("games").setDescription("Open the NovaHub games arcade"),
  new SlashCommandBuilder().setName("botinfo").setDescription("Show NovaCore public bot information"),
  new SlashCommandBuilder().setName("diagnostics").setDescription("Check NovaCore server configuration")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("autopilot").setDescription("Configure NovaCore automatic management")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(s=>s.setName("status").setDescription("Show AutoPilot status"))
    .addSubcommand(s=>s.setName("run").setDescription("Run automatic setup and repair now"))
    .addSubcommand(s=>s.setName("mode").setDescription("Choose automatic, assisted or manual mode")
      .addStringOption(o=>o.setName("mode").setDescription("AutoPilot mode").setRequired(true)
        .addChoices(
          {name:"Automatic",value:"automatic"},
          {name:"Assisted",value:"assisted"},
          {name:"Manual",value:"manual"}
        ))),
  new SlashCommandBuilder().setName("commands").setDescription("List all available commands"),

  new SlashCommandBuilder().setName("profile").setDescription("Show a profile").addUserOption(o=>o.setName("user").setDescription("Optional user")),
  new SlashCommandBuilder().setName("rank").setDescription("Show rank and level").addUserOption(o=>o.setName("user").setDescription("Optional user")),
  new SlashCommandBuilder().setName("leaderboard").setDescription("Display server leaderboard"),
  new SlashCommandBuilder().setName("balance").setDescription("Show your balance").addUserOption(o=>o.setName("user").setDescription("Optional user")),
  new SlashCommandBuilder().setName("daily").setDescription("Claim your daily reward"),
  new SlashCommandBuilder().setName("birthday").setDescription("Save your birthday").addStringOption(o=>o.setName("date").setDescription("DD-MM").setRequired(true)),
  new SlashCommandBuilder().setName("afk").setDescription("Set an AFK message").addStringOption(o=>o.setName("reason").setDescription("AFK reason")),
  new SlashCommandBuilder().setName("reminder").setDescription("Create a reminder")
    .addSubcommand(s=>s.setName("add").setDescription("Add reminder")
      .addIntegerOption(o=>o.setName("minutes").setDescription("Minutes from now").setMinValue(1).setRequired(true))
      .addStringOption(o=>o.setName("text").setDescription("Reminder text").setRequired(true))),
  new SlashCommandBuilder().setName("suggest").setDescription("Send a suggestion").addStringOption(o=>o.setName("text").setDescription("Suggestion").setRequired(true)),
  new SlashCommandBuilder().setName("report").setDescription("Report a member").addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("reason").setDescription("Reason").setRequired(true)),
  new SlashCommandBuilder().setName("avatar").setDescription("Show user's avatar").addUserOption(o=>o.setName("user").setDescription("Optional user")),
  new SlashCommandBuilder().setName("user").setDescription("Show information about a user").addUserOption(o=>o.setName("user").setDescription("Optional user")),
  new SlashCommandBuilder().setName("server").setDescription("Show information about the server"),
  new SlashCommandBuilder().setName("channel").setDescription("Show information about the channel"),
  new SlashCommandBuilder().setName("announce").setDescription("Send an announcement")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o=>o.setName("channel").setDescription("Target channel").setRequired(true))
    .addStringOption(o=>o.setName("message").setDescription("Announcement").setRequired(true)),
  new SlashCommandBuilder().setName("pin").setDescription("Pin a message")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o=>o.setName("message_id").setDescription("Message ID").setRequired(true)),
  new SlashCommandBuilder().setName("poll").setDescription("Create a simple poll")
    .addStringOption(o=>o.setName("question").setDescription("Question").setRequired(true))
    .addStringOption(o=>o.setName("option1").setDescription("Option 1").setRequired(true))
    .addStringOption(o=>o.setName("option2").setDescription("Option 2").setRequired(true)),

  new SlashCommandBuilder().setName("kick").setDescription("Kick a member").setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("reason").setDescription("Reason")),
  new SlashCommandBuilder().setName("ban").setDescription("Ban a member permanently or temporarily").setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption(o=>o.setName("user").setDescription("User").setRequired(true))
    .addIntegerOption(o=>o.setName("minutes").setDescription("Optional temporary ban duration in minutes").setMinValue(1).setMaxValue(43200))
    .addStringOption(o=>o.setName("reason").setDescription("Reason")),
  new SlashCommandBuilder().setName("timeout").setDescription("Timeout a member").setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(o=>o.setName("user").setDescription("User").setRequired(true))
    .addIntegerOption(o=>o.setName("minutes").setDescription("Minutes").setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption(o=>o.setName("reason").setDescription("Reason")),
  new SlashCommandBuilder().setName("warn").setDescription("Warn a member").setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)).addStringOption(o=>o.setName("reason").setDescription("Reason").setRequired(true)),
  new SlashCommandBuilder().setName("purge").setDescription("Delete recent messages").setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption(o=>o.setName("amount").setDescription("1-100").setMinValue(1).setMaxValue(100).setRequired(true)),

  new SlashCommandBuilder().setName("ticket").setDescription("Ticket tools")
    .addSubcommand(s=>s.setName("open").setDescription("Open a support ticket").addStringOption(o=>o.setName("reason").setDescription("Reason")))
    .addSubcommand(s=>s.setName("close").setDescription("Close the current ticket")),
  new SlashCommandBuilder().setName("giveaway").setDescription("Create a giveaway").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addIntegerOption(o=>o.setName("minutes").setDescription("Duration").setMinValue(1).setRequired(true))
    .addStringOption(o=>o.setName("prize").setDescription("Prize").setRequired(true)),

  new SlashCommandBuilder().setName("lfg").setDescription("Create an LFG party and optional private voice room")
    .addStringOption(o=>o.setName("game").setDescription("Game").setRequired(true))
    .addStringOption(o=>o.setName("details").setDescription("Details").setRequired(true))
    .addIntegerOption(o=>o.setName("slots").setDescription("Party size").setMinValue(2).setMaxValue(10))
    .addBooleanOption(o=>o.setName("voice").setDescription("Create a private party voice channel")),

  new SlashCommandBuilder().setName("meme").setDescription("Post a random meme-style message"),
  new SlashCommandBuilder().setName("fish").setDescription("Go fishing"),
  new SlashCommandBuilder().setName("coin").setDescription("Heads or tails"),
  new SlashCommandBuilder().setName("blackjack").setDescription("Play a quick blackjack hand"),
  new SlashCommandBuilder().setName("character").setDescription("Search-style character command").addStringOption(o=>o.setName("name").setDescription("Character name").setRequired(true)),
  ...["hug","highfive","poke","pat","cuddle","kiss","slap"].map(name=>
    new SlashCommandBuilder().setName(name).setDescription(`${name} another user`).addUserOption(o=>o.setName("user").setDescription("User").setRequired(true))
  ),
  new SlashCommandBuilder().setName("item").setDescription("Economy item commands")
    .addSubcommand(s=>s.setName("shop").setDescription("View item shop"))
    .addSubcommand(s=>s.setName("use").setDescription("Use an item").addStringOption(o=>o.setName("item").setDescription("Item name").setRequired(true))),

  new SlashCommandBuilder().setName("join").setDescription("Join your voice channel"),
  new SlashCommandBuilder().setName("connect").setDescription("Join your voice channel"),
  new SlashCommandBuilder().setName("leave").setDescription("Leave voice"),
  new SlashCommandBuilder().setName("play").setDescription("Search and play music by song or artist name")
    .addStringOption(o=>o.setName("song").setDescription("Song, artist, or search terms").setRequired(true)),
  new SlashCommandBuilder().setName("playurl").setDescription("Play a direct audio URL (advanced)")
    .addStringOption(o=>o.setName("url").setDescription("Direct playable audio URL").setRequired(true)),
  new SlashCommandBuilder().setName("stop").setDescription("Stop current audio"),
  new SlashCommandBuilder().setName("podcast").setDescription("Play latest podcast episode from RSS")
    .addStringOption(o=>o.setName("rss").setDescription("Podcast RSS feed URL").setRequired(true)),
  new SlashCommandBuilder().setName("queue").setDescription("Show current queue"),
  new SlashCommandBuilder().setName("skip").setDescription("Skip current track"),
  new SlashCommandBuilder().setName("pause").setDescription("Pause audio"),
  new SlashCommandBuilder().setName("resume").setDescription("Resume audio"),


  new SlashCommandBuilder().setName("playing").setDescription("Show the currently playing audio"),
  new SlashCommandBuilder().setName("rewind").setDescription("Rewind current audio")
    .addIntegerOption(o=>o.setName("seconds").setDescription("Seconds").setMinValue(1).setMaxValue(300).setRequired(true)),
  new SlashCommandBuilder().setName("seek").setDescription("Seek to a timestamp")
    .addIntegerOption(o=>o.setName("seconds").setDescription("Seconds from start").setMinValue(0).setRequired(true)),
  new SlashCommandBuilder().setName("shuffle").setDescription("Shuffle the music queue"),
  new SlashCommandBuilder().setName("radio").setDescription("Radio commands")
    .addSubcommand(s=>s.setName("play").setDescription("Play a direct radio stream").addStringOption(o=>o.setName("url").setDescription("Direct stream URL").setRequired(true)))
    .addSubcommand(s=>s.setName("status").setDescription("Show current radio/audio status")),
  new SlashCommandBuilder().setName("playlists").setDescription("Playlist commands")
    .addSubcommand(s=>s.setName("create").setDescription("Create a playlist").addStringOption(o=>o.setName("name").setDescription("Playlist name").setRequired(true)))
    .addSubcommand(s=>s.setName("delete").setDescription("Delete a playlist").addStringOption(o=>o.setName("name").setDescription("Playlist name").setRequired(true)))
    .addSubcommand(s=>s.setName("show").setDescription("Show your playlists"))
    .addSubcommand(s=>s.setName("add").setDescription("Add a direct audio URL").addStringOption(o=>o.setName("playlist").setDescription("Playlist").setRequired(true)).addStringOption(o=>o.setName("url").setDescription("Audio URL").setRequired(true)))
    .addSubcommand(s=>s.setName("play").setDescription("Play a saved playlist").addStringOption(o=>o.setName("name").setDescription("Playlist").setRequired(true))),
  new SlashCommandBuilder().setName("role").setDescription("Show information about a role")
    .addRoleOption(o=>o.setName("role").setDescription("Role").setRequired(true)),
  new SlashCommandBuilder().setName("invite").setDescription("Show information about an invite")
    .addStringOption(o=>o.setName("code").setDescription("Invite code").setRequired(true)),
  new SlashCommandBuilder().setName("invites").setDescription("Show a user's invite count")
    .addUserOption(o=>o.setName("user").setDescription("Optional user")),
  new SlashCommandBuilder().setName("reddit").setDescription("Reddit lookup preview")
    .addSubcommand(s=>s.setName("subreddit").setDescription("Show subreddit info").addStringOption(o=>o.setName("name").setDescription("Subreddit").setRequired(true)))
    .addSubcommand(s=>s.setName("user").setDescription("Show Reddit user info").addStringOption(o=>o.setName("name").setDescription("Username").setRequired(true))),
  new SlashCommandBuilder().setName("youtube").setDescription("YouTube lookup preview")
    .addSubcommand(s=>s.setName("channel").setDescription("YouTube channel lookup").addStringOption(o=>o.setName("query").setDescription("Channel").setRequired(true)))
    .addSubcommand(s=>s.setName("video").setDescription("YouTube video lookup").addStringOption(o=>o.setName("query").setDescription("Video").setRequired(true))),
  new SlashCommandBuilder().setName("8ball").setDescription("Ask the magic 8-ball")
    .addStringOption(o=>o.setName("question").setDescription("Question").setRequired(true)),
  new SlashCommandBuilder().setName("gif").setDescription("GIF search preview")
    .addStringOption(o=>o.setName("query").setDescription("Search term").setRequired(true)),

  new SlashCommandBuilder().setName("coins").setDescription("Economy admin tools")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s=>s.setName("add").setDescription("Add coins")
      .addUserOption(o=>o.setName("user").setDescription("User").setRequired(true))
      .addIntegerOption(o=>o.setName("amount").setDescription("Amount").setMinValue(1).setRequired(true)))
    .addSubcommand(s=>s.setName("remove").setDescription("Remove coins")
      .addUserOption(o=>o.setName("user").setDescription("User").setRequired(true))
      .addIntegerOption(o=>o.setName("amount").setDescription("Amount").setMinValue(1).setRequired(true))),
  new SlashCommandBuilder().setName("rules").setDescription("Show the server rules panel"),

  new SlashCommandBuilder().setName("autorole").setDescription("Configure automatic roles for new members")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand(s=>s.setName("add").setDescription("Add an automatic role")
      .addRoleOption(o=>o.setName("role").setDescription("Role").setRequired(true)))
    .addSubcommand(s=>s.setName("remove").setDescription("Remove an automatic role")
      .addRoleOption(o=>o.setName("role").setDescription("Role").setRequired(true)))
    .addSubcommand(s=>s.setName("list").setDescription("List automatic roles")),
  new SlashCommandBuilder().setName("tempvoice").setDescription("Temporary voice channel tools")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand(s=>s.setName("setup").setDescription("Create the Join to Create voice system")),
  new SlashCommandBuilder().setName("starboard").setDescription("Starboard settings")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s=>s.setName("threshold").setDescription("Set required star reactions")
      .addIntegerOption(o=>o.setName("stars").setDescription("Number of stars").setMinValue(1).setMaxValue(20).setRequired(true))),
  new SlashCommandBuilder().setName("server-counters").setDescription("Create/update live member and voice counters")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  new SlashCommandBuilder().setName("party").setDescription("LFG party tools")
    .addSubcommand(s=>s.setName("close").setDescription("Close your current LFG party"))
    .addSubcommand(s=>s.setName("invite").setDescription("Invite a member to your party")
      .addUserOption(o=>o.setName("user").setDescription("Member to invite").setRequired(true)))
    .addSubcommand(s=>s.setName("kick").setDescription("Remove a member from your party")
      .addUserOption(o=>o.setName("user").setDescription("Member to remove").setRequired(true))),
  new SlashCommandBuilder().setName("ping").setDescription("Check NovaCore latency"),


  new SlashCommandBuilder().setName("untimeout").setDescription("Remove a member timeout")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)),
  new SlashCommandBuilder().setName("warnings").setDescription("Show a member's warnings")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(o=>o.setName("user").setDescription("User").setRequired(true)),
  new SlashCommandBuilder().setName("unban").setDescription("Unban a Discord user by ID")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addStringOption(o=>o.setName("user_id").setDescription("Discord user ID").setRequired(true))
    .addStringOption(o=>o.setName("reason").setDescription("Reason")),

  new SlashCommandBuilder().setName("blacklist").setDescription("NovaHub blacklist management")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addSubcommand(s=>s.setName("add").setDescription("Blacklist a member")
      .addUserOption(o=>o.setName("user").setDescription("Member").setRequired(true))
      .addStringOption(o=>o.setName("reason").setDescription("Reason").setRequired(true)))
    .addSubcommand(s=>s.setName("remove").setDescription("Remove a user from blacklist")
      .addStringOption(o=>o.setName("user_id").setDescription("Discord user ID").setRequired(true)))
    .addSubcommand(s=>s.setName("list").setDescription("Show blacklist")),

  new SlashCommandBuilder().setName("send").setDescription("Submit media/content for staff review")
    .addSubcommand(s=>s.setName("in").setDescription("Send content into the approval queue")
      .addChannelOption(o=>o.setName("channel").setDescription("Channel where approved content should appear").setRequired(true))
      .addStringOption(o=>o.setName("text").setDescription("Caption/text"))
      .addAttachmentOption(o=>o.setName("file").setDescription("Clip/image/video/file"))),

  new SlashCommandBuilder().setName("qotd").setDescription("Question of the day")
    .addSubcommand(s=>s.setName("post").setDescription("Post a question now"))
    .addSubcommand(s=>s.setName("answer").setDescription("Answer today's question")
      .addStringOption(o=>o.setName("answer").setDescription("Your answer").setRequired(true))),

  new SlashCommandBuilder().setName("quiz").setDescription("Community quiz")
    .addSubcommand(s=>s.setName("post").setDescription("Post a random gaming quiz")),

  new SlashCommandBuilder().setName("task").setDescription("Team task management")
    .addSubcommand(s=>s.setName("add").setDescription("Add a team task")
      .addStringOption(o=>o.setName("title").setDescription("Task title").setRequired(true))
      .addStringOption(o=>o.setName("details").setDescription("Details"))
      .addUserOption(o=>o.setName("user").setDescription("Assign to team member")))
    .addSubcommand(s=>s.setName("list").setDescription("List open team tasks"))
    .addSubcommand(s=>s.setName("done").setDescription("Mark a task done")
      .addIntegerOption(o=>o.setName("id").setDescription("Task ID").setRequired(true)))
    .addSubcommand(s=>s.setName("remove").setDescription("Delete a task")
      .addIntegerOption(o=>o.setName("id").setDescription("Task ID").setRequired(true))),

  new SlashCommandBuilder().setName("stream").setDescription("Stream/YouTube announcement tools")
    .addSubcommand(s=>s.setName("post").setDescription("Post a live stream or video link")
      .addStringOption(o=>o.setName("platform").setDescription("YouTube / Twitch / Kick / Other").setRequired(true)
        .addChoices(
          {name:"YouTube",value:"YouTube"},
          {name:"Twitch",value:"Twitch"},
          {name:"Kick",value:"Kick"},
          {name:"Other",value:"Other"}
        ))
      .addStringOption(o=>o.setName("title").setDescription("Stream/video title").setRequired(true))
      .addStringOption(o=>o.setName("url").setDescription("Public URL").setRequired(true))),

  new SlashCommandBuilder().setName("level-test").setDescription("Send a test level-up message")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder().setName("gaming-news").setDescription("Gaming news tools")
    .addSubcommand(s=>s.setName("check").setDescription("Check for major gaming news now")),


  new SlashCommandBuilder().setName("panel").setDescription("Post a NovaHub interactive button panel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o=>o.setName("type").setDescription("Panel type").setRequired(true).addChoices(
      {name:"Tickets / Help",value:"tickets"},
      {name:"Music",value:"music"},
      {name:"Suggestions",value:"suggestions"},
      {name:"Levels",value:"levels"},
      {name:"Media / Clips",value:"media"},
      {name:"Watchparty",value:"watchparty"},
      {name:"Streams / YouTube",value:"streams"},
      {name:"Team Tasks",value:"tasks"},
      {name:"Welcome",value:"welcome"},
      {name:"Commands",value:"commands"},
      {name:"Birthday",value:"birthday"},
      {name:"Counting",value:"counting"},
      {name:"Starboard",value:"starboard"}
    )),


  new SlashCommandBuilder().setName("setup").setDescription("Configure any NovaHub channel/system")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(o=>o.setName("type").setDescription("System/channel type").setRequired(true).setAutocomplete(true))
    .addChannelOption(o=>o.setName("channel").setDescription("Target channel (defaults to current channel)")),

  new SlashCommandBuilder().setName("setup-list").setDescription("Show all available NovaHub setup types")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("setup-all").setDescription("Auto-configure all recognized NovaHub text channels")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder().setName("shop").setDescription("NovaCore economy shop")
    .addSubcommand(s=>s.setName("show").setDescription("Show available shop roles"))
    .addSubcommand(s=>s.setName("buy-role").setDescription("Buy a cosmetic Discord role")
      .addRoleOption(o=>o.setName("role").setDescription("Role to purchase").setRequired(true))),
  new SlashCommandBuilder().setName("shop-role").setDescription("Admin shop role configuration")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand(s=>s.setName("add").setDescription("Add a Discord role to the economy shop")
      .addRoleOption(o=>o.setName("role").setDescription("Role").setRequired(true))
      .addIntegerOption(o=>o.setName("price").setDescription("Coin price").setMinValue(1).setRequired(true)))
    .addSubcommand(s=>s.setName("remove").setDescription("Remove a Discord role from the shop")
      .addRoleOption(o=>o.setName("role").setDescription("Role").setRequired(true))),
  new SlashCommandBuilder().setName("welcome-test").setDescription("Preview the welcome message")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder().setName("say").setDescription("Make bot send text").setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o=>o.setName("text").setDescription("Text").setRequired(true))
].map(c=>c.toJSON());
