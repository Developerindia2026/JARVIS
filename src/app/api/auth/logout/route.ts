import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();

    const token = cookieStore.delete('token');

    return NextResponse.json({ message: 'token revoked' }, { status: 200 });
  } catch (error) {
    console.log(error);
    return NextResponse.json({ message: 'internal server error' }, { status: 500 });
  }
}
