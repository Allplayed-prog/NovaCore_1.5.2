import "dotenv/config";
import { REST, Routes } from "discord.js";
import { commands } from "./commands.js";

if (!process.env.DISCORD_TOKEN) throw new Error("Missing DISCORD_TOKEN");
if (!process.env.DISCORD_CLIENT_ID) throw new Error("Missing DISCORD_CLIENT_ID");

const scope=(process.env.COMMAND_SCOPE||"guild").toLowerCase();
const guildId=process.env.DISCORD_GUILD_ID;

if(scope==="guild" && !guildId) throw new Error("Missing DISCORD_GUILD_ID for guild command deployment.");

console.log(`Deploying ${commands.length} commands (${scope} scope)...`);

if(commands.length > 100){
  console.error(`Too many Discord commands: ${commands.length}/100`);
  process.exit(1);
}

const rest=new REST({version:"10"}).setToken(process.env.DISCORD_TOKEN);

try{
  const route=scope==="global"
    ? Routes.applicationCommands(process.env.DISCORD_CLIENT_ID)
    : Routes.applicationGuildCommands(process.env.DISCORD_CLIENT_ID,guildId);

  await rest.put(route,{body:commands});
  console.log(`Commands deployed successfully: ${commands.length}/100 (${scope})`);
}catch(error){
  console.error(
    "Command deployment failed:",
    error?.code ?? error?.status ?? "unknown",
    error?.message ?? String(error)
  );
  process.exit(1);
}
