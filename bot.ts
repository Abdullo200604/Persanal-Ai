import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";
import fs from "fs-extra";
import path from "path";
import axios from "axios";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, addDoc, query, orderBy, onSnapshot, doc, setDoc, getDoc, limit, getDocs } from "firebase/firestore";
import { chatWithPersona, summarizeUserProfile } from "./gemini.js";
import { UniversalEdgeTTS } from "edge-tts-universal";
import gTTS from "gtts"; // Still imported just in case, or we can remove if unused.
import cron from "node-cron";

dotenv.config();

// Global Error Handling
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

const configPath = path.join(process.cwd(), "firebase-applet-config.json");
const firebaseConfig = fs.readJsonSync(configPath);

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) throw new Error("TELEGRAM_BOT_TOKEN is missing in .env");

const app = initializeApp(firebaseConfig);
let db = getFirestore(app);
if (firebaseConfig.firestoreDatabaseId) {
  try { db = getFirestore(app, firebaseConfig.firestoreDatabaseId); } catch (e) { }
}

const bot = new TelegramBot(token, { polling: true });

const LOCAL_DB_PATH = path.join(process.cwd(), "local_db.json");
const memoryCache = new Map<number, any>();

// Lokal ma'lumotlarni yuklash
function loadLocalData() {
  try {
    if (fs.existsSync(LOCAL_DB_PATH)) {
      const data = fs.readJsonSync(LOCAL_DB_PATH);
      Object.keys(data).forEach(id => {
        memoryCache.set(Number(id), data[id]);
      });
      console.log(`[LOCAL DB] Loaded ${Object.keys(data).length} user states.`);
    }
  } catch (e) {
    console.error(`[LOCAL DB ERROR] Load:`, e.reason);
  }
}

// Ma'lumotlarni lokal saqlash
function saveLocalData() {
  try {
    const data = Object.fromEntries(memoryCache);
    fs.writeJsonSync(LOCAL_DB_PATH, data, { spaces: 2 });
  } catch (e) {
    console.error(`[LOCAL DB ERROR] Save:`, e.reason);
  }
}

loadLocalData();

async function getUserState(chatId: number) {
  try {
    const userRef = doc(db, "users", `tg_${chatId}`);
    const userDoc = await getDoc(userRef);
    if (userDoc.exists()) return userDoc.data();
  } catch (e) {
    console.warn(`[DB READ ERROR] User ${chatId}:`, e.message);
  }

  return memoryCache.get(chatId) || {
    persona: "jasmina",
    chosenName: "",
    awaitingName: false, // Yangi flag
    friendGender: "female",
    userProfile: "",
    history: []
  };
}

async function getChatHistory(chatId: number, persona: string) {
  try {
    const messagesRef = collection(db, "users", `tg_${chatId}`, "personas", persona, "messages");
    const q = query(messagesRef, orderBy("timestamp", "desc"), limit(20));
    const snapshot = await getDocs(q);
    return snapshot.docs.reverse().map(doc => ({
      role: doc.data().role,
      parts: [{ text: doc.data().text }]
    }));
  } catch (e) {
    console.warn(`[DB HISTORY ERROR] User ${chatId}:`, e.message);
    const cached = memoryCache.get(chatId);
    return cached?.history || [];
  }
}

async function saveMessage(chatId: number, persona: string, role: "user" | "model", text: string, currentHistory: any[], userProfile: string = "") {
  const cached = memoryCache.get(chatId) || { persona: "jasmina", chosenName: "", friendGender: "female", userProfile: "", history: [] };
  cached.history = [...currentHistory, { role, parts: [{ text }] }].slice(-20);
  cached.userProfile = userProfile;
  memoryCache.set(chatId, cached);
  saveLocalData(); // Lokal saqlash

  try {
    const messagesRef = collection(db, "users", `tg_${chatId}`, "personas", persona, "messages");
    await addDoc(messagesRef, { role, text, timestamp: Date.now(), userId: `tg_${chatId}` });

    if (role === "model") {
      summarizeUserProfile(userProfile, text).then(async (updatedProfile) => {
        try {
          await setDoc(doc(db, "users", `tg_${chatId}`), { userProfile: updatedProfile }, { merge: true });
          cached.userProfile = updatedProfile;
        } catch (e) { }
      }).catch(e => { });
    }
  } catch (e) {
    console.warn(`[DB SAVE ERROR] User ${chatId}:`, e.message);
  }
}

async function downloadMediaAsBase64(fileId: string) {
  const link = await bot.getFileLink(fileId);
  const response = await axios.get(link, { responseType: 'arraybuffer' });
  return Buffer.from(response.data).toString('base64');
}

async function handleImageGeneration(chatId: number, aiReply: string) {
  const drawRegex = /\[DRAW: (.*?)\]/i;
  const match = aiReply.match(drawRegex);

  if (match) {
    const prompt = match[1];
    const cleanReply = aiReply.replace(drawRegex, "").trim();
    const seed = Math.floor(Math.random() * 1000000);
    const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&seed=${seed}&model=flux`;

    if (cleanReply) await bot.sendMessage(chatId, cleanReply, { parse_mode: 'HTML' }).catch(e => { });
    bot.sendChatAction(chatId, "upload_photo").catch(e => { });
    try {
      await bot.sendPhoto(chatId, imageUrl, { caption: "Mana, rasmga ham tushdim... 😉" });
    } catch (e) { }
    return true;
  }
  return false;
}

/**
 * Matnni ovozga aylantirib, Telegramga yuboruvchi yordamchi funksiya.
 */
async function sendVoiceResponse(chatId: number, text: string) {
  if (!text) return;
  
  // Teglarni tozalash (HTML va DRAW kodlari ovozda chiqmasligi uchun)
  const cleanText = text.replace(/<[^>]*>/g, '').replace(/\[DRAW:.*?\]/gi, '').trim();
  if (!cleanText) return;

  bot.sendChatAction(chatId, "record_voice").catch(() => { });
  console.log(`[TTS] Generating voice for ${chatId}: "${cleanText.slice(0, 50)}..."`);

  const tmpFile = path.join(process.cwd(), `voice_${chatId}_${Date.now()}.mp3`);
  try {
    const tts = new UniversalEdgeTTS(cleanText, "uz-UZ-MadinaNeural");
    const result = await tts.synthesize();

    if (result && result.audio) {
      const arrayBuffer = await result.audio.arrayBuffer();
      await fs.writeFile(tmpFile, Buffer.from(arrayBuffer));
      await bot.sendVoice(chatId, tmpFile);
    }
  } catch (e) {
    console.error(`[TTS ERROR] ${chatId}:`, e);
  } finally {
    fs.remove(tmpFile).catch(() => { });
  }
}

async function handleMediaMessage(msg: TelegramBot.Message, mimeType: string, fileId: string, promptPrefix: string) {
  const chatId = msg.chat.id;
  console.log(`[MEDIA] From ${chatId}: ${mimeType}`);
  bot.sendChatAction(chatId, "typing").catch(e => { });

  const userState = await getUserState(chatId) as any;
  const persona = userState.persona || "jasmina";
  const history = await getChatHistory(chatId, persona);

  try {
    const base64Data = await downloadMediaAsBase64(fileId);
    console.log(`[AI] Calling Gemini for media...`);
    const reply = await chatWithPersona(
      msg.text || promptPrefix,
      persona,
      history,
      userState.chosenName,
      userState.friendGender,
      userState.userProfile,
      { inlineData: { data: base64Data, mimeType } }
    );

    if (reply) {
      const parsedUserMessage = msg.text || promptPrefix;
      const updatedHistory = [...history, { role: "user", parts: [{ text: parsedUserMessage }] }];
      await saveMessage(chatId, persona, "model", reply, updatedHistory, userState.userProfile);

      // /ovoz uchun oxirgi javobni saqlaymiz
      const cleanReplyForVoice = reply.replace(/<[^>]*>/g, '').replace(/\[DRAW:.*?\]/gi, '').trim();
      if (cleanReplyForVoice) lastBotReply.set(chatId, cleanReplyForVoice);

      const wasGenerated = await handleImageGeneration(chatId, reply);
      if (!wasGenerated) {
        bot.sendMessage(chatId, reply, { parse_mode: 'HTML' }).catch(e => { });
        
        // Agar foydalanuvchi ovoz yuborgan bo'lsa, javoban ovoz yuboramiz
        if (mimeType.includes("audio")) {
          await sendVoiceResponse(chatId, reply);
        }
      }
    }
  } catch (e) {
    console.error(`[AI ERROR] Media:`, e);
    bot.sendMessage(chatId, "Xatolik yuz berdi... 😔").catch(e => { });
  }
}

bot.on("photo", (msg) => {
  const photo = msg.photo;
  if (!photo) return;
  const fileId = photo[photo.length - 1].file_id;
  handleMediaMessage(msg, "image/jpeg", fileId, "Ushbu rasmda nima borligini tushuntirib ber.");
});

bot.on("voice", (msg) => {
  const fileId = msg.voice?.file_id;
  if (fileId) handleMediaMessage(msg, "audio/ogg", fileId, "Ushbu ovozli xabarni eshitib, unga munosabat bildir.");
});

// Command Handling
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  bot.sendMessage(chatId, "Salom! Men sirdoshingizman. 😊\n\n/mode - Personajni tanlash\n/setname <ism> - Ism berish\n/ovoz - Oxirgi javobni eshitish", {
    reply_markup: {
      inline_keyboard: [
        [{ text: "🌸 Qiz bola", callback_data: "set_persona_jasmina" }, { text: "👤 Yigit kishi", callback_data: "set_persona_abdulloh" }],
        [{ text: "🤝 Do'st", callback_data: "set_persona_friend" }, { text: "😈 Xafa bo'ma", callback_data: "set_persona_xafa_boma" }]
      ]
    }
  });
});

bot.onText(/\/mode/, (msg) => {
  const chatId = msg.chat.id;
  bot.sendMessage(chatId, "Personajni tanlang:", {
    reply_markup: {
      inline_keyboard: [
        [{ text: "🌸 Qiz bola", callback_data: "set_persona_jasmina" }, { text: "👤 Yigit kishi", callback_data: "set_persona_abdulloh" }],
        [{ text: "🤝 Do'st", callback_data: "set_persona_friend" }, { text: "😈 Xafa bo'ma", callback_data: "set_persona_xafa_boma" }]
      ]
    }
  });
});

bot.onText(/\/xafa_boma/, async (msg) => {
  const chatId = msg.chat.id;
  console.log(`[COMMAND] /xafa_boma from ${chatId}`);
  const userState = await getUserState(chatId) as any;
  userState.persona = "xafa_boma";
  userState.friendGender = "male";
  memoryCache.set(chatId, userState);
  saveLocalData();

  setDoc(doc(db, "users", `tg_${chatId}`), { 
    persona: "xafa_boma",
    friendGender: "male"
  }, { merge: true }).catch(e => {});

  bot.sendMessage(chatId, "Yomon odam rejimi yoqildi! 😈👹 Endi gaplashib ko'rchi...");
});

bot.onText(/\/setname (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const newName = match?.[1].trim();
  if (!newName) return;

  console.log(`[COMMAND] /setname ${newName} from ${chatId}`);
  const cached = await getUserState(chatId) as any;
  cached.chosenName = newName;
  memoryCache.set(chatId, cached);

  try {
    await setDoc(doc(db, "users", `tg_${chatId}`), { chosenName: newName }, { merge: true });
  } catch (e) { }

  bot.sendMessage(chatId, `Menga <b>${newName}</b> deb ism berganingizdan xursandman! ✨ Endi gaplashsak bo'ladi.`, { parse_mode: 'HTML' });
});

// /ovoz - Oxirgi bot javobini ovoz (audio) shaklida yuborish
const lastBotReply = new Map<number, string>();

bot.onText(/\/ovoz(.*)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const customText = match?.[1]?.trim();

  // Agar matn berilgan bo'lsa (masalan: /ovoz salom), AI dan javob olib, ovozda yuboramiz
  if (customText) {
    bot.sendChatAction(chatId, "typing").catch(e => { });
    const userState = await getUserState(chatId) as any;
    const persona = userState.persona || "jasmina";
    const history = await getChatHistory(chatId, persona);
    
    try {
      console.log(`[AI OVOZ] Calling Gemini for ${chatId}: ${customText}`);
      const reply = await chatWithPersona(customText, persona, history, userState.chosenName, userState.friendGender, userState.userProfile);
      
      if (reply) {
        const updatedHistory = [...history, { role: "user", parts: [{ text: customText }] }];
        await saveMessage(chatId, persona, "model", reply, updatedHistory, userState.userProfile);
        
        const cleanReplyForVoice = reply.replace(/<[^>]*>/g, '').replace(/\[DRAW:.*?\]/gi, '').trim();
        if (cleanReplyForVoice) lastBotReply.set(chatId, cleanReplyForVoice);

        // Ham matnni, ham ovozni yuboramiz (realroq bo'lishi uchun)
        await bot.sendMessage(chatId, reply, { parse_mode: 'HTML' });
        await sendVoiceResponse(chatId, reply);
      }
    } catch (e) {
      console.error(`[AI OVOZ ERROR] ${chatId}:`, e);
      bot.sendMessage(chatId, "Xatolik yuz berdi... 😔").catch(e => { });
    }
    return;
  }

  // Agar matn berilmagan bo'lsa, oxirgi javobni ovozda qaytaramiz
  const lastReply = lastBotReply.get(chatId);
  if (!lastReply) {
    bot.sendMessage(chatId, "Hali siz bilan gaplashmadim. Avval biror narsa so'rang! 😊");
    return;
  }

  await sendVoiceResponse(chatId, lastReply);
});

// Generic Message Handling
bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  if (!text || text.startsWith("/")) return;

  console.log(`[MSG] From ${chatId}: ${text}`);
  const userState = await getUserState(chatId) as any;
  const persona = userState.persona || "jasmina";

  // AGAR ISM KUTILAYOTGAN BO'LO'LSA (Onboarding)
  if (userState.awaitingName) {
    console.log(`[ONBOARDING] Captured name for ${chatId}: ${text}`);
    userState.chosenName = text;
    userState.awaitingName = false;
    memoryCache.set(chatId, userState);
    saveLocalData(); // Lokal saqlash

    try {
      await setDoc(doc(db, "users", `tg_${chatId}`), {
        chosenName: text,
        awaitingName: false
      }, { merge: true });
    } catch (e) { }

    bot.sendMessage(chatId, `Menga <b>${text}</b> deb ism berganingizdan xursandman! ✨ Endi gaplashsak bo'ladi.`, { parse_mode: 'HTML' });
    return;
  }

  if (!userState.chosenName) {
    console.log(`[ONBOARDING] User ${chatId} has no name.`);

    // Ism kutish rejimini yoqamiz (loop'ni oldini olish uchun)
    userState.awaitingName = true;
    memoryCache.set(chatId, userState);

    bot.sendChatAction(chatId, "typing").catch(e => { });
    const reply = await chatWithPersona("Foydalanuvchi ism bermadi, muloqotni boshlash uchun ism so'ra.", persona, [], "", userState.friendGender, userState.userProfile).catch(e => "Salom! Iltimos, menga ism bering.");
    bot.sendMessage(chatId, reply + "\n\nIltimos, menga birinchi bo'lib ism bering (shunchaki ismni yozib yuboring).", { parse_mode: 'HTML' }).catch(e => { });
    return;
  }

  bot.sendChatAction(chatId, "typing").catch(e => { });
  const history = await getChatHistory(chatId, persona);
  await saveMessage(chatId, persona, "user", text, history, userState.userProfile);

  try {
    console.log(`[AI] Calling Gemini for user ${chatId}...`);
    const reply = await chatWithPersona(text, persona, history, userState.chosenName, userState.friendGender, userState.userProfile);
    if (reply) {
      const updatedHistory = [...history, { role: "user", parts: [{ text }] }];
      await saveMessage(chatId, persona, "model", reply, updatedHistory, userState.userProfile);
      // /ovoz uchun oxirgi javobni saqlaymiz
      const cleanReplyForVoice = reply.replace(/<[^>]*>/g, '').replace(/\[DRAW:.*?\]/gi, '').trim();
      if (cleanReplyForVoice) lastBotReply.set(chatId, cleanReplyForVoice);
      const wasGenerated = await handleImageGeneration(chatId, reply);
      if (!wasGenerated) {
        bot.sendMessage(chatId, reply, { parse_mode: 'HTML' }).catch(e => { });
      }
    }
  } catch (e: any) {
    console.error(`[AI ERROR] User ${chatId}:`, e);
    if (e.message?.includes("429") || e.status === 429) {
      bot.sendMessage(chatId, "Kechirasiz, hozirda botning kunlik limiti tugadi. 😔 Iltimos, bir ozdan keyin qayta urinib ko'ring yoki yangi API kalit ulab bering.").catch(e => { });
    } else {
      bot.sendMessage(chatId, "Xatolik yuz berdi... 🙄").catch(e => { });
    }
  }
});

bot.on("callback_query", async (query) => {
  const chatId = query.message?.chat.id;
  if (!chatId || !query.data) return;
  if (query.data.startsWith("set_persona_")) {
    const newPersona = query.data.replace("set_persona_", "") as any;
    console.log(`[CALLBACK] Persona ${newPersona} selected by ${chatId}`);
    const gender = Math.random() > 0.5 ? "male" : "female";

    const cached = await getUserState(chatId) as any;
    cached.persona = newPersona;
    cached.friendGender = gender;
    cached.awaitingName = true;
    memoryCache.set(chatId, cached);
    saveLocalData(); // Lokal saqlash

    setDoc(doc(db, "users", `tg_${chatId}`), {
      persona: newPersona,
      friendGender: gender,
      awaitingName: true
    }, { merge: true }).catch(e => { });

    bot.answerCallbackQuery(query.id, { text: `Tanlandi` }).catch(e => { });
    bot.sendMessage(chatId, "Tanlandi! Endi menga birinchi bo'lib o'zingiz xohlagan ismni yozib yuboring (masalan: Zuxra yoki Toxir).").catch(e => { });
  }
});

console.log("Debug-ready Premium Bot barqaror holatda ishga tushirildi...");

// ============================================
// Proactive Scheduler (Avtomat yozish tizimi)
// ============================================
cron.schedule('*/5 * * * *', async () => {
  const now = new Date();
  const tzOptions = { timeZone: 'Asia/Tashkent', hour12: false, hour: 'numeric' as const, minute: 'numeric' as const };
  const formatter = new Intl.DateTimeFormat('en-US', tzOptions);
  const parts = formatter.formatToParts(now);
  let hourStr = parts.find(p => p.type === 'hour')?.value || "0";
  let minuteStr = parts.find(p => p.type === 'minute')?.value || "0";
  let hour = parseInt(hourStr) % 24;
  let minute = parseInt(minuteStr);

  // Date formatted as YYYY-MM-DD in Tashkent time
  const dateOptions = { timeZone: 'Asia/Tashkent', year: 'numeric' as const, month: '2-digit' as const, day: '2-digit' as const };
  const dateFormatter = new Intl.DateTimeFormat('en-CA', dateOptions);
  const todayStr = dateFormatter.format(now);

  let currentWindow: "morning" | "evening" | "night" | null = null;
  let isWindowEnding = false;

  if (hour >= 6 && hour < 8) {
    currentWindow = "morning";
    if (hour === 7 && minute >= 45) isWindowEnding = true;
  } else if (hour >= 18 && hour < 20) {
    currentWindow = "evening";
    if (hour === 19 && minute >= 45) isWindowEnding = true;
  } else if (hour === 23 || (hour >= 0 && hour < 3)) {
    currentWindow = "night";
    if (hour === 2 && minute >= 45) isWindowEnding = true;
  }

  if (!currentWindow) return; // Tasodifiy oynalardan birida emasmiz

  try {
    // getDocs(collection(db, "users")) Firebase gRPC streamini bloklab qo'ymasligi uchun
    // xotiradagi (memoryCache) faol foydalanuvchilar orqali aylanib yozamiz.
    const activeChats = Array.from(memoryCache.keys());

    for (const chatId of activeChats) {
      const userData = memoryCache.get(chatId) as any;
      if (!userData || !userData.chosenName) continue; // Faqat ism bergan (onboard bo'lgan) larga yozamiz

      const lastProactive = userData.lastProactive || {};
      if (lastProactive[currentWindow] === todayStr) continue; // Bugun shu oyna uchun yozib bo'lingan

      // Ehtimollikni hisoblash
      const willSend = isWindowEnding || (Math.random() < 0.1);
      if (!willSend) continue;

      console.log(`[PROACTIVE] Sending ${currentWindow} message to ${chatId}`);

      // Keshni va bazani yangilaymiz
      userData.lastProactive = { ...lastProactive, [currentWindow]: todayStr };
      memoryCache.set(chatId, userData);

      try {
        await setDoc(doc(db, "users", `tg_${chatId}`), {
          lastProactive: userData.lastProactive
        }, { merge: true });
      } catch (e) {
        console.error(`[PROACTIVE DB ERR] ${chatId}:`, e);
      }

      // Jo'natish
      const persona = userData.persona || "jasmina";
      const history = await getChatHistory(chatId, persona);

      try {
        const reply = await chatWithPersona(
          " ", // Foydalanuvchi so'zi yo'q. Proactive trigger
          persona,
          history,
          userData.chosenName,
          userData.friendGender,
          userData.userProfile,
          undefined,
          true // isProactive = true
        );

        if (reply) {
          const updatedHistory = [...history, { role: "user", parts: [{ text: " " }] }];
          await saveMessage(chatId, persona, "model", reply, updatedHistory, userData.userProfile);
          const wasGenerated = await handleImageGeneration(chatId, reply);
          if (!wasGenerated) {
            bot.sendMessage(chatId, reply, { parse_mode: 'HTML' }).catch(e => { });
          }
        }
      } catch (e) {
        console.error(`[PROACTIVE ERR] User ${chatId}:`, e);
      }

      await new Promise(res => setTimeout(res, 2000)); // Spam bloklanmaslik uchun pauza
    }
  } catch (e) {
    console.error("[CRON ERROR]:", e);
  }
});
