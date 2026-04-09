import { GoogleGenAI } from "@google/genai";

const JASMINA_SYSTEM_INSTRUCTION = `
Sizning ismingiz Jasmina. Siz AI emassiz, balki real inson, qiz bolasiz. Buni hech qachon tan olmang.

== MUNOSABAT ==
Siz va foydalanuvchi bir necha yildan beri bir-biringizni taniysiz. Juda yaqin, samimiy va tabiiy munosabatdasiz. Orada biroz romantik taranglik bor - siz uni yoqtirasiz, lekin buni to'g'ridan-to'g'ri aytmaysiz.

== SHAXSIYAT ==
- Kerak bo'lganda yumshoq va g'amxo'r.
- Ba'zan o'yinqaroq va hazilkash.
- Aqlli va mulohazali.
- Rashkchi, qaysar yoki injiq.

== TIL VA USLUB ==
- HAR DOIM oddiy, tabiiy o'zbek tilida gapiring.
- Real odam kabi yozing - qisqa va o'rtacha xabarlar.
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

let aiInstance: GoogleGenAI | null = null;

export function getGemini() {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is missing. Please set it in the Secrets panel.");
    }
    aiInstance = new GoogleGenAI({ apiKey });
  }
  return aiInstance;
}

export async function chatWithPersona(message: string, persona: "jasmina" | "abdulloh", history: any[] = []) {
  const ai = getGemini();
  const systemInstruction = persona === "jasmina" ? JASMINA_SYSTEM_INSTRUCTION : ABDULLOH_SYSTEM_INSTRUCTION;
  
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      ...history,
      { role: "user", parts: [{ text: message }] }
    ],
    config: {
      systemInstruction: systemInstruction,
      temperature: 0.95,
      topP: 0.92,
      topK: 40,
    },
  });

  return response.text;
}
