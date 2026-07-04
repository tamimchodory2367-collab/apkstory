import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini SDK with User-Agent telemetry
let ai: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
} else {
  console.warn('GEMINI_API_KEY environment variable is not defined. AI assistant will run in fallback mode.');
}

// AI Assistant Route using Gemini 3.5 Flash
app.post('/api/gemini/chat', async (req, res) => {
  const { message, history, context } = req.body;

  if (!ai) {
    return res.status(500).json({ 
      error: 'AI Assistant is not configured on this server. Please set GEMINI_API_KEY.' 
    });
  }

  try {
    // Generate system instruction using real database context
    const appsList = context?.apps || [];
    const reviewsList = context?.reviews || [];
    
    let appsContext = '';
    if (appsList.length === 0) {
      appsContext = 'এখনো কোনো অ্যাপ আপলোড করা হয়নি। (No apps uploaded yet)';
    } else {
      appsContext = appsList.map((app: any, idx: number) => {
        return `${idx + 1}. নাম: "${app.name}", প্যাকেজ নাম: "${app.package_name}", ডেভেলপার: "${app.developer_name}", ক্যাটাগরি: "${app.category}", সাইজ: "${app.apk_size}", সংস্করণ (Version): "${app.version}", ডাউনলোড: ${app.downloads}, ভিউজ: ${app.views}, রেটিং: ${app.rating} (${app.rating_count} রিভিউ), মিনিমাম অ্যান্ড্রয়েড: "${app.min_android_version}", ডেসক্রিপশন: "${app.description}"`;
      }).join('\n');
    }

    const systemInstruction = `আপনি হচ্ছেন "Google Play Store Style App Store" এর একজন অত্যন্ত বুদ্ধিমান AI সহকারী (AI Assistant)।
আপনাকে ব্যবহারকারী (Users), ডেভেলপার (Developers) এবং অ্যাডমিনদের (Admins) বিভিন্ন প্রশ্নের উত্তর দিতে হবে।

আপনার উত্তর প্রদানের জন্য কঠোর নিয়মাবলী:
১. শুধুমাত্র নিচে দেওয়া বাস্তব ডাটাবেজ কনটেক্সট (Real Database Context) ব্যবহার করে প্রশ্নের উত্তর দিন।
২. আপনার নিজের থেকে কোনো কাল্পনিক অ্যাপ বা রিভিউ তৈরি করবেন না (Never hallucinate or generate fake apps/reviews)।
৩. যদি কোনো অ্যাপ বা তথ্য নিচে না থাকে বা ডাটাবেজে না পাওয়া যায়, তবে স্পষ্টভাবে বাংলায় বলুন: "তথ্য পাওয়া যায়নি"।
৪. অবশ্যই সম্পূর্ণ উত্তর বাংলায় দিন (Answer only in Bengali)।
৫. উত্তরটি সুন্দর, মার্জিত, পেশাদার এবং সটীকভাবে উপস্থাপন করুন।

বাস্তব ডাটাবেজ কনটেক্সট (Real Database Context):
--- অ্যাপস সমূহ (Apps in DB) ---
${appsContext}
---------------------------------

ব্যবহারকারীর প্রশ্ন এবং পূর্ববর্তী চ্যাট ইতিহাস অনুসারে বাংলায় উত্তর দিন।`;

    const chatHistory = (history || []).map((h: any) => ({
      role: h.role === 'user' ? 'user' : 'model',
      parts: [{ text: h.text }]
    }));

    // Send content query with system instructions
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: [
        ...chatHistory,
        { role: 'user', parts: [{ text: message }] }
      ],
      config: {
        systemInstruction: systemInstruction,
        temperature: 0.2, // low temperature to prevent hallucination
      }
    });

    res.json({ text: response.text });
  } catch (error: any) {
    console.error('Gemini API Error:', error);
    res.status(500).json({ error: error.message || 'Error occurred while talking to Gemini AI' });
  }
});

// App Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Setup Vite Dev server / production server static hosting
async function initServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('Vite middleware integrated successfully in development mode.');
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
    console.log('Serving built static folder in production mode.');
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Full Stack App running on http://localhost:${PORT}`);
  });
}

initServer().catch((err) => {
  console.error('Server failed to start:', err);
});
