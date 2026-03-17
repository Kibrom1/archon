import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
dotenv.config();
async function listModels() {
    const apiKey = process.env.GEMINI_API_KEY;
    const ai = new GoogleGenAI({ apiKey });
    try {
        const response = await ai.models.list();
        // In @google/genai, the response might be an array or have a models property
        console.log('Available Models:');
        if (Array.isArray(response)) {
            response.forEach(m => console.log(`- ${m.name}`));
        }
        else {
            console.log(JSON.stringify(response, null, 2));
        }
    }
    catch (error) {
        console.error('Error listing models:', error);
    }
}
listModels();
