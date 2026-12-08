import { NextResponse } from 'next/server';
import pool from '@/lib/database';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export async function POST(request: Request) {
  const { username, email, password } = await request.json();

  if (!username || !email || !password) {
    return NextResponse.json({ message: 'All fields are required' }, { status: 400 });
  }

  try {
    const checkExistingEmail = await pool.query(`select id from users where email=$1`, [email]);

    if (checkExistingEmail.rows.length > 0) {
      return NextResponse.json({ message: 'email is already registered' }, { status: 409 });
    } else {
      const hashPassword = await bcrypt.hash(password, 10);

      const addUser = await pool.query(
        `insert into users (username, email, password) values ($1, $2, $3) returning username, email, id`,
        [username, email, hashPassword]
      );

      const user = addUser.rows[0];

      const secret = process.env.JWTKEY!;

      if (!secret) {
        throw new Error('JWTKEY is not configured');
      }

      const token = jwt.sign(
        {
          user: user.username,
          email: user.email,
          id: user.id,
        },
        secret,
        {
          expiresIn: '7d',
        }
      );

      const response = NextResponse.json(
        { message: 'token generated successfully' },
        { status: 200 }
      );

      response.cookies.set('token', token, {
        httpOnly: true,
        path: '/',
      });

      return response;
    }
  } catch (error) {
    console.log(error);
    return NextResponse.json({ message: 'Internal Server Failure, try again!' }, { status: 500 });
  }
}
