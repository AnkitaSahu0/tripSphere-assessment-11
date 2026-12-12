import dotenv from 'dotenv';import {existsSync} from 'node:fs';import {resolve} from 'node:path';import pg from 'pg';import pino from 'pino';
const envPath=existsSync(resolve(process.cwd(),'../../.env'))?resolve(process.cwd(),'../../.env'):resolve(process.cwd(),'.env');dotenv.config({path:envPath});
const log=pino({name:'tripsphere-api'});
export const pool=new pg.Pool({connectionString:process.env.DATABASE_URL_POOLED||process.env.DATABASE_URL,max:process.env.VERCEL?5:15,idleTimeoutMillis:30000,connectionTimeoutMillis:5000,statement_timeout:10000,ssl:process.env.NODE_ENV==='production'?{rejectUnauthorized:true}:undefined});
pool.on('error',err=>log.error({err},'unexpected postgres pool error'));
export async function pingDatabase(){await pool.query('SELECT 1')}
