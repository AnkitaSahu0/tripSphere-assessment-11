import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import {randomUUID} from 'node:crypto';
import {app} from './server';
import {pingDatabase,pool} from './db';

const suite=process.env.RUN_DB_INTEGRATION==='1'?describe:describe.skip;
const secret=process.env.JWT_ACCESS_SECRET||'integration-only-secret-that-is-not-used-in-production';
const ranges=[['2029-06-12','2029-06-14'],['2029-06-20','2029-06-22']];
const keys=Array.from({length:6},()=>randomUUID());
let token='';let userId='';let roomId='';

suite('reservation consistency with PostgreSQL',()=>{
  beforeAll(async()=>{
    await pingDatabase();
    const created=await pool.query('INSERT INTO users(email,password_hash,full_name) VALUES($1,$2,$3) RETURNING id',[
      `integration-${randomUUID()}@example.invalid`,await bcrypt.hash('private-test-password-123',4),'Integration traveler'
    ]);
    userId=created.rows[0].id;
    token=jwt.sign({email:'integration@example.invalid',name:'Integration traveler',role:'traveler'},secret,{subject:userId,expiresIn:'15m',issuer:'tripsphere',audience:'tripsphere-web'});
    const room=await pool.query("SELECT id FROM room_types WHERE name='Terrace Suite' AND property_id=(SELECT id FROM properties WHERE slug='casa-marea')");
    roomId=room.rows[0].id;
    for(const [start,end] of ranges){
      await pool.query("INSERT INTO inventory_days(room_type_id,stay_date,available_count) SELECT $1,d::date,1 FROM generate_series($2::date,$3::date-1,interval '1 day') d ON CONFLICT(room_type_id,stay_date) DO UPDATE SET available_count=1,rate_override=NULL",[roomId,start,end]);
    }
  });

  afterAll(async()=>{
    if(roomId){
      const reservations=await pool.query('SELECT id FROM reservations WHERE idempotency_key=ANY($1::text[])',[keys]);
      for(const row of reservations.rows){
        await pool.query('DELETE FROM notifications WHERE reservation_id=$1',[row.id]);
        await pool.query('DELETE FROM refunds WHERE payment_id IN (SELECT id FROM payments WHERE reservation_id=$1)',[row.id]);
        await pool.query('DELETE FROM payments WHERE reservation_id=$1',[row.id]);
        await pool.query('DELETE FROM audit_events WHERE entity_id=$1',[row.id]);
        await pool.query('DELETE FROM reservations WHERE id=$1',[row.id]);
      }
      for(const [start,end] of ranges)await pool.query('UPDATE inventory_days SET available_count=1,rate_override=NULL WHERE room_type_id=$1 AND stay_date >= $2::date AND stay_date < $3::date',[roomId,start,end]);
    }
    if(userId)await pool.query('DELETE FROM users WHERE id=$1',[userId]);
  });

  it('allows one overlapping hold and releases inventory after a failed payment',async()=>{
    const [checkIn,checkOut]=ranges[0];
    const body={propertySlug:'casa-marea',roomName:'Terrace Suite',checkIn,checkOut,guestCount:2,guestName:'Integration traveler',guestEmail:'integration@example.invalid'};
    const responses=await Promise.all([
      request(app).post('/api/v1/reservations').set('Authorization',`Bearer ${token}`).send({...body,idempotencyKey:keys[0]}),
      request(app).post('/api/v1/reservations').set('Authorization',`Bearer ${token}`).send({...body,idempotencyKey:keys[1]})
    ]);
    expect(responses.map(response=>response.status).sort()).toEqual([201,409]);
    const held=responses.find(response=>response.status===201)!.body.data.reservation;
    expect(held.status).toBe('held');
    const payment=await request(app).post(`/api/v1/reservations/${held.id}/pay`).set('Authorization',`Bearer ${token}`).send({sandboxOutcome:'failure',idempotencyKey:keys[2]});
    expect(payment.status).toBe(402);
    const state=await pool.query('SELECT status FROM reservations WHERE id=$1',[held.id]);
    expect(state.rows[0].status).toBe('expired');
    const inventory=await pool.query('SELECT MIN(available_count)::int AS min FROM inventory_days WHERE room_type_id=$1 AND stay_date >= $2::date AND stay_date < $3::date',[roomId,checkIn,checkOut]);
    expect(inventory.rows[0].min).toBe(1);
  });

  it('replays an idempotent reservation without a second inventory decrement',async()=>{
    const [checkIn,checkOut]=ranges[0];
    const body={propertySlug:'casa-marea',roomName:'Terrace Suite',checkIn,checkOut,guestCount:2,guestName:'Integration traveler',guestEmail:'integration@example.invalid',idempotencyKey:keys[3]};
    const first=await request(app).post('/api/v1/reservations').set('Authorization',`Bearer ${token}`).send(body);
    const second=await request(app).post('/api/v1/reservations').set('Authorization',`Bearer ${token}`).send(body);
    expect(first.status).toBe(201);
    expect(first.body.data.reservation.id).toBe(second.body.data.reservation.id);
    expect(second.body.data.replayed).toBe(true);
    const inventory=await pool.query('SELECT MIN(available_count)::int AS min FROM inventory_days WHERE room_type_id=$1 AND stay_date >= $2::date AND stay_date < $3::date',[roomId,checkIn,checkOut]);
    expect(inventory.rows[0].min).toBe(0);
  });

  it('confirms a paid stay and restores inventory when cancelled',async()=>{
    const [checkIn,checkOut]=ranges[1];
    const held=await request(app).post('/api/v1/reservations').set('Authorization',`Bearer ${token}`).send({propertySlug:'casa-marea',roomName:'Terrace Suite',checkIn,checkOut,guestCount:2,guestName:'Integration traveler',guestEmail:'integration@example.invalid',idempotencyKey:keys[4]});
    expect(held.status).toBe(201);
    const id=held.body.data.reservation.id;
    const paid=await request(app).post(`/api/v1/reservations/${id}/pay`).set('Authorization',`Bearer ${token}`).send({sandboxOutcome:'success',idempotencyKey:keys[5]});
    expect(paid.status).toBe(200);
    expect((await pool.query('SELECT status FROM reservations WHERE id=$1',[id])).rows[0].status).toBe('confirmed');
    const canceled=await request(app).post(`/api/v1/reservations/${id}/cancel`).set('Authorization',`Bearer ${token}`).send({});
    expect(canceled.status).toBe(200);
    expect(canceled.body.data.refund.status).toBe('succeeded');
    const inventory=await pool.query('SELECT MIN(available_count)::int AS min FROM inventory_days WHERE room_type_id=$1 AND stay_date >= $2::date AND stay_date < $3::date',[roomId,checkIn,checkOut]);
    expect(inventory.rows[0].min).toBe(1);
  });
});
