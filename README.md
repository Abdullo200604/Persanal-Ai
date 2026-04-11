# Sirdosh AI

Sirdosh AI — bu to'liq multimodal (ovoz, rasm, xotira va insoniy hissiyotlarga ega) Telegram orqali ishlaydigan anonim bot tizimidir. O'zining noyob "Chuqur xotira" (Deep Memory) tizimi orqali har bir foydalanuvchini individual tanib oladi, yoqtirgan narsalarini yodda saqlaydi va uzluksiz do'stona muloqot qila oladi.

## Imkoniyatlari

* **Ovozli muloqot (STT):** Foydalanuvchilarning ovozli xabarlarini to'liq eshitadi va tushunadi.
* **Ko'rish qobiliyati (Vision):** Yuborilgan rasmlarni analiz qiladi va o'zining hissiy/do'stona munosabatini bildiradi.
* **Rasm chizish (Image Gen):** Xuddi haqiqiy insonlardek reallashgan "Selfielarini" yubora oladi (**Pollinations AI** yordamida).
* **Chuqur Xotira (Memory Cache + Firestore):** Foydalanuvchi ismini, ishini, jinsini va qiziqishlarini yodda saqlaydi. Server hatto off-line holatda (Firebase Permission xatoliklarida ham) xotiradan ma'lumot uzatish imkoniyatiga ega ("Crash-proof" tizim).
* **Insoniy Xarakter (RLHF Bypassed):** Tizim sun'iy intellekt ekanini umuman tan olmaydi va haqiqiy insonlardek empatiya bildiradi.

## Texnologik Stack

* **Google Gemini 2.5 Flash:** Asosiy AI yadrosi. Tezkor multimodal qobiliyatlari uchun tanlanilgan.
* **Axios & fs-extra:** Fayllarni tahlil qilish uchun.
* **Node.js Telegram Bot API:** Telegram orqali interfeys yaratish uchun.
* **Firebase Firestore:** Chuqur xotira ma'lumotlar bazasi (Foydalanuvchi loglari va profili).
* **TypeScript:** Kuchli typing tizimi xatoliklarni oldini olish uchun joriy qilindi.

## Qanday ishga tushiriladi?

1. Loyihani yuklab oling.
2. Bot uchun kerakli bo'lgan `.env` faylini quyidagi konfiguratsiyaga mos ravishda yarating:
   \`\`\`
   GEMINI_API_KEY=your_gemini_api_key
   TELEGRAM_BOT_TOKEN=your_telegram_bot_token
   \`\`\`
3. Zarur kutubxonalarni o'rnating: `npm install`
4. Loyihani ishga tushiring: `npx tsx bot.ts`

## Esklatma
Loyiha faqat Node muhitida va CLI commandada ishlaydi. Alohida Front-end tizimlar olib tashlangan holda maksimal darajada qisqartirilgan va optimallashtirilgan.
