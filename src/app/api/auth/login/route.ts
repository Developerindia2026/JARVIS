import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import Jwt from 'jsonwebtoken';
import pool from '@/lib/database';

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();

    const verifyEmail = await pool.query(
      `select id, email, username, password from users where email=$1`,
      [email]
    );

    if (verifyEmail.rows.length === 0) {
      return NextResponse.json({ message: 'email not found' }, { status: 401 });
    } else {
      const user = verifyEmail.rows[0];

      const compareHash = await bcrypt.compare(password, user.password);

      if (!compareHash) {
        return NextResponse.json({ message: 'passsord not matched' }, { status: 401 });
      } else {
        const secret = process.env.JWTKEY!;

        const token = Jwt.sign(
          {
            email: user.email,
            id: user.id,
            name: user.username,
          },
          secret,
          {
            expiresIn: '7d',
          }
        );

        const response = NextResponse.json({ message: 'login successfully done' }, { status: 200 });

        response.cookies.set('token', token, {
          httpOnly: true,
        });

        return response;
      }
    }
  } catch (error) {
    console.log(error);
    return NextResponse.json({ message: 'internal server error' }, { status: 500 });
  }
}
