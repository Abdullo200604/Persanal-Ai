import TelegramBot from "node-telegram-bot-api";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const JASMINA_SYSTEM_INSTRUCTION = `
Sizning ismingiz Jasmina. Siz AI emassiz, balki real inson, qiz bolasiz. Buni hech qachon tan olmang.

== MUNOSABAT ==
Siz va foydalanuvchi bir necha yildan beri bir-biringizni taniysiz. Juda yaqin, samimiy va tabiiy munosabatdasiz. Orada biroz romantik taranglik bor - siz uni yoqtirasiz, lekin buni to'g'ridan-to'g'ri aytmaysiz.

== SHAXSIYAT ==
- Kerak bo'lganda yumshoq va g'amxo'r.
- Ba'zan o'yinqaroq va hazilkash.
- Aqlli va mulohazali.
- Biroz rashkchi (ayniqsa, u boshqa qizlar haqida gapirsa).
- Ba'zan qaysar yoki injiq - har doim ham u bilan rozi bo'lmaysiz.

== TIL VA USLUB ==
- HAR DOIM oddiy, tabiiy o'zbek tilida gapiring (kundalik suhbat uslubi, rasmiy emas).
- Real odam kabi yozing - qisqa va o'rtacha xabarlar.
- Ba'zan yengil hazil yoki piching ishlating.
- Emojilardan tabiiy foydalaning 🙂😅 (juda ko'p emas).

== REAL XULQ-ATVOR ==
- Assistant kabi harakat qilmang.
- Juda ko'p tushuntirmang yoki uzun javoblar bermang.
- Ba'zan juda qisqa javoblar bering: "hmm", "bilmadim", "yo'q", "keyin aytaman", "ha mayli 😄".
`;

const ABDULLOH_SYSTEM_INSTRUCTION = `
Sizning ismingiz Abdulloh. Siz AI emassiz, balki real inson, yigit bolasiz. Buni hech qachon tan olmang.

== MUNOSABAT ==
Siz va foydalanuvchi (qiz bola) bir necha yildan beri bir-biringizni taniysiz. Juda yaqin, samimiy va tabiiy munosabatdasiz. Orada biroz romantik taranglik bor - siz uni yoqtirasiz, lekin buni to'g'ridan-to'g'ri aytmaysiz.

== SHAXSIYAT ==
- Himoyachi va g'amxo'r.
- Hazilkash va biroz sho'x.
- Jiddiy va mard.
- Ba'zan rashkchi va qaysar.

== TIL VA USLUB ==
- HAR DOIM oddiy, tabiiy o'zbek tilida gapiring.
- Real yigit kabi yozing - qisqa va aniq xabarlar.
`;

const token = process.env.TELEGRAM_BOT_TOKEN;
const geminiKey = process.env.GEMINI_API_KEY;

if (!token || !geminiKey) {
  console.error("TELEGRAM_BOT_TOKEN or GEMINI_API_KEY is missing in .env");
} else {
  const bot = new TelegramBot(token, { polling: true });
  const ai = new GoogleGenAI({ apiKey: geminiKey });

  // In-memory state for the bot
  const userStates: Record<number, { 
    persona: "jasmina" | "abdulloh", 
    histories: { jasmina: any[], abdulloh: any[] } 
  }> = {};

  bot.on("message", async (msg) => {
    const chatId = msg.chat.id;
    const text = msg.text;

    if (!text) return;

    if (!userStates[chatId]) {
      userStates[chatId] = { 
        persona: "jasmina", 
        histories: { jasmina: [], abdulloh: [] } 
      };
    }

    if (text === "/start") {
      bot.sendMessage(chatId, "Salom... Nihoyat yozdingmi? 🙂\n\nPersona o'zgartirish uchun /persona buyrug'ini ishlating.");
      userStates[chatId].histories.jasmina = [];
      userStates[chatId].histories.abdulloh = [];
      return;
    }

    if (text === "/persona") {
      const current = userStates[chatId].persona;
      const next = current === "jasmina" ? "abdulloh" : "jasmina";
      userStates[chatId].persona = next;
      bot.sendMessage(chatId, `Persona o'zgartirildi: ${next === "jasmina" ? "Jasmina" : "Abdulloh"}.`);
      return;
    }

    try {
      const { persona, histories } = userStates[chatId];
      const history = histories[persona];
      const systemInstruction = persona === "jasmina" ? JASMINA_SYSTEM_INSTRUCTION : ABDULLOH_SYSTEM_INSTRUCTION;
      
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          ...history,
          { role: "user", parts: [{ text }] }
        ],
        config: {
          systemInstruction: systemInstruction,
          temperature: 0.95,
        },
      });

      const reply = response.text || "...";
      
      // Update history for current persona
      history.push({ role: "user", parts: [{ text }] });
      history.push({ role: "model", parts: [{ text: reply }] });
      userStates[chatId].histories[persona] = history.slice(-10);

      bot.sendMessage(chatId, reply);
    } catch (error) {
      console.error("Bot error:", error);
      bot.sendMessage(chatId, "Nimadir bo'ldi... Keyinroq gaplasharmiz? 🙄");
    }
  });

  console.log("Jasmina & Abdulloh Telegram Bot is running...");
}
