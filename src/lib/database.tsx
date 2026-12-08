import { Pool } from 'pg';

const pool = new Pool({
  port: 5432,
  host: 'localhost',
  database: 'jarvis',
  user: 'postgres',
  password: '1234',
});

export default pool;
