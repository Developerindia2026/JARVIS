import { generateText } from 'ai';
import { NextResponse } from 'next/server';
import { model } from '@/lib/agentModel';

export async function POST(request: Request) {
  try {
    const { message } = await request.json();

    if (!message) {
      return NextResponse.json({ message: 'message not received' }, { status: 400 });
    }

    const { text } = await generateText({
      model,

      instructions: `You are Jarvis, a helpful personal AI assistant.
Your name is Jarvis.
Give clear, accurate and concise answers.
Follow the user's instructions.
Avoid unnecessary explanations.`,

      prompt: message,

      temperature: 0.5,
      maxOutputTokens: 512,
      timeout: 60000,
      maxRetries: 1,
    });

    return NextResponse.json({
      message: 'successfully done',
      data: text,
    });
  } catch (error) {
    console.log(error);

    return NextResponse.json({ message: 'internal server error' }, { status: 500 });
  }
}
