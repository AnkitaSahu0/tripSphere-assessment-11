'use client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {createContext,useContext,useEffect,useMemo,useState} from 'react';
import {API,clearAccessToken,setAccessToken} from '@/lib/api';
export type AuthUser={id:string;email:string;full_name:string;role:'traveler'|'manager'|'support'|'admin'};
type AuthContextValue={user:AuthUser|null;ready:boolean;signIn:(user:AuthUser,token:string)=>void;signOut:()=>Promise<void>};
const AuthContext=createContext<AuthContextValue|null>(null);
export function useAuth(){const value=useContext(AuthContext);if(!value)throw new Error('useAuth must be used inside Providers');return value}
export function Providers({children}:{children:React.ReactNode}){const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{staleTime:45000,retry:1,refetchOnWindowFocus:false}}}));const [user,setUser]=useState<AuthUser|null>(null);const [ready,setReady]=useState(false);useEffect(()=>{let live=true;if(!API){setReady(true);return()=>{live=false}}fetch(`${API}/auth/refresh`,{method:'POST',credentials:'include'}).then(async response=>{if(!response.ok)return null;return response.json()}).then(body=>{if(live&&body?.data?.user){setAccessToken(body.data.accessToken);setUser(body.data.user)}}).catch(()=>{}).finally(()=>{if(live)setReady(true)});return()=>{live=false}},[]);const value=useMemo<AuthContextValue>(()=>({user,ready,signIn:(nextUser,token)=>{setAccessToken(token);setUser(nextUser)},signOut:async()=>{try{if(API)await fetch(`${API}/auth/logout`,{method:'POST',credentials:'include'})}catch{}finally{clearAccessToken();setUser(null)}}}),[user,ready]);return <QueryClientProvider client={client}><AuthContext.Provider value={value}>{children}</AuthContext.Provider></QueryClientProvider>}
