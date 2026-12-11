import type {Request} from 'express';
export type Role='traveler'|'manager'|'support'|'admin';
export type User={id:string;email:string;full_name:string;role:Role};
export type AuthRequest=Request&{user?:User;requestId?:string};
