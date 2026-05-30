require("dotenv").config();
const fs = require("fs");
const cron = require("node-cron");
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  SlashCommandBuilder,
  REST,
  Routes,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");

// =====================
// CONFIG
// =====================
const dataFile = "./data.json";

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const CHANNEL_ID = process.env.CHANNEL_ID;
const GUILD_ID = process.env.GUILD_ID;

// =====================
// DEFAULT DATA
// =====================
const defaultData = {
  schedule: {
    0: { title: "Sunday", events: [{ name: "Canyon of the World Tree Depth", time: "21:15" }] },
    1: { title: "Monday", events: [{ name: "Vale of Ragnarok", time: "21:30" }] },
    2: { title: "Tuesday", events: [{ name: "Server Battle", time: "20:00" }] },
    3: {
      title: "Wednesday",
      events: [
        { name: "Canyon of the World Tree Depth", time: "21:15" },
        { name: "Crossroad of Ragnarok", time: "21:30" },
        { name: "Clan War", time: "20:00" },
      ],
    },
    4: { title: "Thursday", events: [{ name: "Sindris Treasure Island", time: "20:00" }] },
    5: {
      title: "Friday",
      events: [
        { name: "Crossroad of Ragnarok", time: "21:30" },
        { name: "Folkvang 5F", time: "21:00" },
      ],
    },
    6: {
      title: "Saturday",
      events: [
        { name: "Canyon of the World Tree Depth", time: "21:15" },
        { name: "Vale of Ragnarok", time: "21:30" },
        { name: "Clan War", time: "20:00" },
      ],
    },
  },
};

// =====================
// TIMEZONE FIX (PH)
// =====================
function getPhilippinesDay() {
  return new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Manila" })
  ).getDay();
}

// =====================
// DB SYSTEM (SAFE)
// =====================
function loadDB() {
  try {
    if (!fs.existsSync(dataFile)) {
      fs.writeFileSync(dataFile, JSON.stringify(defaultData, null, 2));
      return defaultData;
    }

    const raw = fs.readFileSync(dataFile, "utf8");
    const parsed = JSON.parse(raw);

    if (!parsed.schedule) throw new Error("Invalid DB");

    // clean broken data
    for (const day in parsed.schedule) {
      if (!Array.isArray(parsed.schedule[day].events)) {
        parsed.schedule[day].events = [];
      }

      parsed.schedule[day].events = parsed.schedule[day].events.filter(
        (e) => e && e.name && e.time
      );
    }

    return parsed;
  } catch (err) {
    console.log("⚠️ DB reset due to corruption");
    fs.writeFileSync(dataFile, JSON.stringify(defaultData, null, 2));
    return defaultData;
  }
}

function saveDB(data) {
  fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));
}

// =====================
// EMBED BUILDER
// =====================
function buildEmbed(dayData) {
  if (!dayData || !Array.isArray(dayData.events)) {
    return new EmbedBuilder()
      .setTitle("No Events Found")
      .setDescription("Schedule is missing or invalid.")
      .setColor(0xff0000);
  }

  const events = dayData.events.filter(e => e?.name && e?.time);

  const embed = new EmbedBuilder()
    .setTitle(`🔥 ${dayData.title} Events`)
    .setColor(0xff4dff)
    .setDescription("📅 **Daily Event Schedule (PH Time)**");

  if (events.length === 0) {
    embed.addFields({
      name: "No Events",
      value: "No scheduled events for today",
    });
  } else {
    embed.addFields(
      events.map(e => ({
        name: `⏰ ${e.time}`,
        value: `🎮 ${e.name}`,
      }))
    );
  }

  return embed.setFooter({ text: "Don't miss your rewards!" }).setTimestamp();
}

// =====================
// CLIENT
// =====================
const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

// =====================
// ANNOUNCEMENT
// =====================
async function sendAnnouncement(reminder = false) {
  try {
    const db = loadDB();
    const today = getPhilippinesDay();
    const data = db.schedule[today];

    const channel = await client.channels.fetch(CHANNEL_ID);
    if (!channel || !data) return;

    await channel.send({
      content: reminder
        ? "@everyone 🔔 **REMINDER: Events Later Today!**"
        : "@everyone 📣 **DAILY EVENT ANNOUNCEMENT**",
      embeds: [buildEmbed(data)],
    });
  } catch (err) {
    console.error("Announcement error:", err);
  }
}

// =====================
// READY + CRON
// =====================
client.once("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);

  cron.schedule("0 8 * * *", () => sendAnnouncement(false));
  cron.schedule("0 18 * * *", () => sendAnnouncement(true));
});

// =====================
// SLASH COMMANDS
// =====================
const commands = [
  new SlashCommandBuilder()
    .setName("events")
    .setDescription("Event system")
    .addSubcommand(s => s.setName("today").setDescription("Show today's events"))
    .addSubcommand(s => s.setName("admin").setDescription("Open admin panel")),
].map(c => c.toJSON());

const rest = new REST({ version: "10" }).setToken(TOKEN);

(async () => {
  try {
    await rest.put(
      Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
      { body: commands }
    );
    console.log("Slash commands registered");
  } catch (err) {
    console.error(err);
  }
})();

// =====================
// INTERACTIONS
// =====================
client.on("interactionCreate", async (interaction) => {
  const db = loadDB();

  // SLASH
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === "events") {
      const sub = interaction.options.getSubcommand();
      const today = getPhilippinesDay();

      if (sub === "today") {
        const data = db.schedule[today];

        if (!data) {
          return interaction.reply({
            content: "❌ No schedule found for today.",
            ephemeral: true,
          });
        }

        return interaction.reply({
          embeds: [buildEmbed(data)],
        });
      }

      if (sub === "admin") {
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("edit_schedule")
            .setLabel("Edit Schedule")
            .setStyle(ButtonStyle.Primary)
        );

        return interaction.reply({
          content: "🛠 Admin Panel",
          components: [row],
          ephemeral: true,
        });
      }
    }
  }

  // BUTTON
  if (interaction.isButton() && interaction.customId === "edit_schedule") {
    const modal = new ModalBuilder()
      .setCustomId("schedule_modal")
      .setTitle("Edit Schedule");

    const dayInput = new TextInputBuilder()
      .setCustomId("day")
      .setLabel("Day (0-6)")
      .setStyle(TextInputStyle.Short);

    const eventsInput = new TextInputBuilder()
      .setCustomId("events")
      .setLabel("name|time, name|time")
      .setStyle(TextInputStyle.Paragraph);

    modal.addComponents(
      new ActionRowBuilder().addComponents(dayInput),
      new ActionRowBuilder().addComponents(eventsInput)
    );

    return interaction.showModal(modal);
  }

  // MODAL
  if (interaction.isModalSubmit() && interaction.customId === "schedule_modal") {
    const day = parseInt(interaction.fields.getTextInputValue("day"));
    const raw = interaction.fields.getTextInputValue("events");

    if (isNaN(day) || day < 0 || day > 6) {
      return interaction.reply({ content: "❌ Invalid day", ephemeral: true });
    }

    const events = raw
      .split(",")
      .map(e => e.trim())
      .map(e => {
        const [name, time] = e.split("|").map(x => x?.trim());
        if (!name || !time) return null;
        return { name, time };
      })
      .filter(Boolean);

    if (!events.length) {
      return interaction.reply({
        content: "❌ Invalid events format",
        ephemeral: true,
      });
    }

    const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
    const data = loadDB();

    data.schedule[day] = {
      title: days[day],
      events,
    };

    saveDB(data);

    return interaction.reply({
      content: `✅ Updated ${days[day]}`,
      ephemeral: true,
    });
  }
});

client.login(TOKEN);