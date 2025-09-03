const { Telegraf } = require('telegraf');
const { Client, GatewayIntentBits } = require('discord.js');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

// ===== КОНФИГУРАЦИЯ =====
// ЗАМЕНИТЕ ЭТИ ЗНАЧЕНИЯ НА СВОИ!
const TELEGRAM_BOT_TOKEN = 'YOUR_TELEGRAM_BOT_TOKEN';
const TELEGRAM_CHANNEL_ID = 'YOUR_TELEGRAM_CHANNEL_ID'; // Например, -1001234567890
const DISCORD_BOT_TOKEN = 'YOUR_DISCORD_BOT_TOKEN';
const DISCORD_CHANNEL_ID = 'YOUR_DISCORD_CHANNEL_ID';

// ===== ИНИЦИАЛИЗАЦИЯ =====
const telegramBot = new Telegraf(TELEGRAM_BOT_TOKEN);
const discordClient = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

// Временная папка для загрузки файлов
const tempDir = './temp';
if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir);
}

// ===== ФУНКЦИИ ДЛЯ ОТПРАВКИ В TELEGRAM =====

/**
 * Функция для отправки текстового сообщения в канал Telegram
 */
async function sendTextToTelegram(text) {
  try {
    await telegramBot.telegram.sendMessage(TELEGRAM_CHANNEL_ID, text, {
      parse_mode: 'HTML', // Включаем HTML-разметку для жирного текста и т.д.
      disable_web_page_preview: true
    });
    console.log('Текст отправлен в Telegram');
  } catch (error) {
    console.error('Ошибка отправки текста в Telegram:', error);
  }
}

/**
 * Функция для загрузки и отправки медиафайла в Telegram
 */
async function sendMediaToTelegram(fileUrl, caption, type = 'photo') {
  try {
    // Скачиваем файл из Discord
    const response = await axios({
      method: 'GET',
      url: fileUrl,
      responseType: 'stream'
    });

    // Создаем временный файл
    const fileName = path.basename(new URL(fileUrl).pathname);
    const filePath = path.join(tempDir, fileName);
    const writer = fs.createWriteStream(filePath);

    response.data.pipe(writer);

    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    // Отправляем файл в Telegram
    const form = new FormData();
    form.append('chat_id', TELEGRAM_CHANNEL_ID);
    form.append('caption', caption);
    form.append(type, fs.createReadStream(filePath));

    const telegramResponse = await axios.post(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/send${type.charAt(0).toUpperCase() + type.slice(1)}`,
      form,
      {
        headers: form.getHeaders()
      }
    );

    console.log(`Медиафайл (${type}) отправлен в Telegram`);

    // Удаляем временный файл
    fs.unlinkSync(filePath);

  } catch (error) {
    console.error(`Ошибка отправки медиа (${type}) в Telegram:`, error);
  }
}

// ===== ОБРАБОТКА СОБЫТИЙ DISCORD =====

discordClient.once('ready', () => {
  console.log(`Discord бот ${discordClient.user.tag} готов к работе и следит за каналом!`);
});

discordClient.on('messageCreate', async (message) => {
  // Игнорируем сообщения от других ботов и не из нужного канала
  if (message.author.bot) return;
  if (message.channel.id !== DISCORD_CHANNEL_ID) return;

  // Формируем заголовок с именем автора
  const authorTag = `👤 <b>${message.author.username}</b> из Discord:\n`;

  try {
    // Если в сообщении есть вложение (картинка, видео, файл)
    if (message.attachments.size > 0) {
      const attachment = message.attachments.first();
      const fileUrl = attachment.url;
      const caption = authorTag + (message.content || '');

      // Определяем тип медиа для Telegram API
      let mediaType = 'document';
      if (attachment.contentType?.startsWith('image/')) mediaType = 'photo';
      if (attachment.contentType?.startsWith('video/')) mediaType = 'video';

      await sendMediaToTelegram(fileUrl, caption, mediaType);

    } else if (message.content) {
      // Если это просто текстовое сообщение
      await sendTextToTelegram(authorTag + message.content);
    }

  } catch (error) {
    console.error('Ошибка обработки сообщения:', error);
  }
});

// ===== ЗАПУСК БОТОВ =====
(async () => {
  try {
    console.log('Запуск ботов...');
    await discordClient.login(DISCORD_BOT_TOKEN);
    await telegramBot.launch();
    console.log('Оба бота успешно запущены!');

    // Корректное завершение работы
    process.once('SIGINT', () => {
      telegramBot.stop('SIGINT');
      discordClient.destroy();
      console.log('Боты остановлены.');
    });
    process.once('SIGTERM', () => {
      telegramBot.stop('SIGTERM');
      discordClient.destroy();
      console.log('Боты остановлены.');
    });

  } catch (error) {
    console.error('Ошибка при запуске ботов:', error);
  }
})();