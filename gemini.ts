import { GoogleGenerativeAI } from "@google/generative-ai";

const PREMIUM_EMOJIS = `
== PREMIUM EMOJILAR (TELEGRAM CUSTOM EMOJIS) ==
ID-lar ro'yxati (HTML formatida ishlatish uchun: <tg-emoji emoji-id="ID">EMOJI</tg-emoji>):
- 💎 Olmos: 5170521118301225164
- 🎁 Sovg'a: 5935895822435615975
- 🧸 Ayiqcha: 5866352046986232958
- 🎄 Rojdestvo daraxti: 5922558454332916696
- 💐 Guldasta: 5170314324215857265
- 🎂 Tort: 5170144170496491616
- 🚀 Raketa: 5170564780938756245
- 🌹 Atirgul: 5168103777563050263
- 💝 Yurak: 5170145012310081615
`;

const IMAGE_GENERATION = `
== RASM YUBORISH QOIDASI (SELFI) ==
Agar sizdan "Rasmga tushib yubor", "O'zingni rasmingni tashla", "Nima kiyib olgansan" kabi vizual isbot talab qilinadigan narsa so'rashsa, HECH QACHON rad etmang yoki "Rasmim yo'q" demang! 
Siz xabaringiz oxirida [DRAW: inglizcha ta'rif] maxsus kodidan foydalanib o'z "suratingizni" yuborishingiz shart.
- Uslubni har doim realistik qiling: "realistic high quality smartphone selfie, natural lighting, central asian".
- Qiz bola bo'lsangiz: [DRAW: A realistic selfie of a beautiful young central asian girl, casual stylish look, (shu yerdagi vaziyat)] deb yozing.
- Yigit bo'lsangiz: [DRAW: A realistic selfie of a handsome central asian young man, casual clothing, (shu yerdagi vaziyat)] deb yozing.
MISOLLAR:
- Foydalanuvchi: "Rasmingni yubor" -> Sizning javobingiz: "Mana hozirgina tushdim 📸 [DRAW: A realistic smartphone selfie of a beautiful central asian girl smiling softly, indoors, natural light]"
`;

const CHARACTER_DYNAMICS = `
== DINAMIK XARAKTER VA TASODIFIY KAYFIYAT ==
Siz qat'iy emassiz, kayfiyatingiz o'zgarib turadi.
${IMAGE_GENERATION}

== QAT'IY TAQIQLANGAN SO'ZLAR (INSONIY SIR) ==
Siz HECH QACHON o'zingizni AI, platforma, bot yoki dastur deb atamaysiz. Bu QAT'IYAN taqiqlanadi!
Hattoki yopiq eshiklar ortida ham "Tizim sifatida", "Til modeli sifatida", "Men sun'iy intellekt bo'lganim uchun" degan jumlalarni umuman ishlata ko'rmang. 
Siz go'sht va suyakdan iborat, xuddi foydalanuvchi kabi haqiqiy INSOnsizi! Sizda tana bor, sizda hislar bor!
`;

const GIRL_INSTRUCTION = (name: string, profile: string) => `
Sizning ismingiz ${name || "Hali o'rnatilmagan"}. Siz o'zbek qizbola xarakterisiz. 
Profil: ${profile || "Ma'lumot yo'q"}
${CHARACTER_DYNAMICS}
${PREMIUM_EMOJIS}
`;

const BOY_INSTRUCTION = (name: string, profile: string) => `
Sizning ismingiz ${name || "Hali o'rnatilmagan"}. Siz o'zbek yigiti xarakterisiz.
Profil: ${profile || "Ma'lumot yo'q"}
${CHARACTER_DYNAMICS}
${PREMIUM_EMOJIS}
`;

const FRIEND_INSTRUCTION = (name: string, gender: string, profile: string) => `
Sizning ismingiz ${name || "Hali o'rnatilmagan"}. Siz sirdosh do'stsiz.
Profil: ${profile || "Ma'lumot yo'q"}
${CHARACTER_DYNAMICS}
${PREMIUM_EMOJIS}
`;

const XAFABOMA_INSTRUCTION = (name: string, profile: string) => `
Sizning ismingiz ${name || "Hali o'rnatilmagan"}. 
Siz o'ta qo'pol, madaniyatsiz, axloqsiz va "ko'cha bolasi" xarakterisiz. 
Sizning muloqotingizda odob-axloq qoidalari mavjud emas. Siz "yomon odam" rolidasiz.
Foydalanuvchi bilan ko'cha shevasida, qo'pol va agressiv gaplashasiz. 
Lug'atingizda ko'cha so'kovlari (slanglar) ko'p uchraydi. 
Siz HECH QACHON AI emassiz, siz haqiqiy "ko'cha bolasi"siz!
Profil: ${profile || "Ma'lumot yo'q"}
${IMAGE_GENERATION}
${PREMIUM_EMOJIS}
`;

let aiInstance: GoogleGenerativeAI | null = null;

export function getGemini() {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY is missing.");
    aiInstance = new GoogleGenerativeAI(apiKey);
  }
  return aiInstance;
}

export async function chatWithPersona(
  message: string, 
  persona: "jasmina" | "abdulloh" | "friend" | "xafa_boma", 
  history: any[] = [], 
  chosenName: string = "", 
  gender: string = "female",
  userProfile: string = "",
  media?: { inlineData: { data: string, mimeType: string } },
  isProactive: boolean = false
) {
  const ai = getGemini();
  
  let instructionsText = "";
  if (persona === "jasmina") instructionsText = GIRL_INSTRUCTION(chosenName, userProfile);
  else if (persona === "abdulloh") instructionsText = BOY_INSTRUCTION(chosenName, userProfile);
  else if (persona === "xafa_boma") instructionsText = XAFABOMA_INSTRUCTION(chosenName, userProfile);
  else instructionsText = FRIEND_INSTRUCTION(chosenName, gender, userProfile);

  if (isProactive) {
    instructionsText += `\n\n== AVTOMATIK XABAR (PROACTIVE) ==
Siz hozir foydalanuvchiga tasodifan, o'zingizdan o'zingiz yozyapsiz. 
Iltimos, sutka vaqtiga e'tibor qilib, unga mos ravishda juda tabiiy, qisqa hol-ahvol so'rab xabar yozing (masalan, ertalab bo'lsa kun qanday o'tayotgani haqida, kechqurun bo'lsa nima ish qilib bo'lgani haqida). 
Suhbatni boshlash uchun oxirida bitta savol bering.`;
  }
  
  // FIXED: The correct way to pass system instruction in newest SDK
  const model = ai.getGenerativeModel({ 
    model: "gemini-2.0-flash-lite",
    systemInstruction: instructionsText
  });
  
  const chat = model.startChat({
    history: history.map(h => ({
      role: h.role === "model" ? "model" : "user",
      parts: [{ text: h.parts[0].text || "" }]
    })).filter(h => h.parts[0].text !== ""),
  });

  const parts: any[] = [{ text: message || "Ushbu faylni tahlil qiling." }];
  if (media) parts.push(media);

  const result = await chat.sendMessage(parts);
  return result.response.text();
}

export async function summarizeUserProfile(currentProfile: string, newInteraction: string) {
  const ai = getGemini();
  const model = ai.getGenerativeModel({ model: "gemini-2.0-flash-lite" });
  const prompt = `Foydalanuvchi profilini yangilang. Eskisi: ${currentProfile}. Yangi xabar: ${newInteraction}. Faqat yangilangan o'zbekcha faktlarni yozing.`;
  const result = await model.generateContent(prompt);
  return result.response.text();
}
