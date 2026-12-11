import {describe,expect,it} from 'vitest';import request from 'supertest';import {app} from './server';
describe('TripSphere API edge behavior',()=>{
 it('returns a live health response without exposing runtime details',async()=>{const response=await request(app).get('/health/live');expect(response.status).toBe(200);expect(response.body).toEqual({status:'ok'});expect(response.headers['x-powered-by']).toBeUndefined()});
 it('rejects invalid account input before touching the database',async()=>{const response=await request(app).post('/api/v1/auth/register').send({fullName:'A',email:'bad',password:'short'});expect(response.status).toBe(400);expect(response.body.error.code).toBe('INVALID_INPUT');expect(response.body.requestId).toBeTruthy()});
 it('requires authentication for reservation access',async()=>{const response=await request(app).get('/api/v1/reservations');expect(response.status).toBe(401);expect(response.body.error.code).toBe('UNAUTHENTICATED')});
 it('rejects a forged payment provider callback',async()=>{const response=await request(app).post('/api/v1/integrations/payment/webhook').send({id:'event-test',provider:'sandbox',paymentReference:'missing',status:'paid'});expect(response.status).toBe(401);expect(response.body.error.code).toBe('INVALID_SIGNATURE')});
});
