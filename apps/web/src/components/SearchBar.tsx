'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, MapPin, Search, Users } from 'lucide-react';
export function SearchBar({compact=false,destination:initialDestination='',checkIn:initialIn='',checkOut:initialOut='',guestCount=2}:{compact?:boolean;destination?:string;checkIn?:string;checkOut?:string;guestCount?:number}) {
 const router=useRouter();const [destination,setDestination]=useState(initialDestination);const [checkIn,setCheckIn]=useState(initialIn);const [checkOut,setCheckOut]=useState(initialOut);const [guests,setGuests]=useState(guestCount);
 useEffect(()=>{setDestination(initialDestination)},[initialDestination]);useEffect(()=>{setCheckIn(initialIn);setCheckOut(initialOut);setGuests(guestCount)},[initialIn,initialOut,guestCount]);
 function submit(e:React.FormEvent){e.preventDefault();const params=new URLSearchParams();if(destination)params.set('destination',destination);if(checkIn)params.set('checkIn',checkIn);if(checkOut)params.set('checkOut',checkOut);params.set('guests',String(guests));router.push(`/search?${params}`)}
 return <form className={`searchbar ${compact?'searchbar-compact':''}`} onSubmit={submit}>
  <label className="search-field destination-field"><MapPin size={18}/><span>Where to?<input aria-label="Destination" placeholder="Search destinations" value={destination} onChange={e=>setDestination(e.target.value)}/></span></label>
  <label className="search-field"><CalendarDays size={17}/><span>Check in<input aria-label="Check-in date" type="date" value={checkIn} onChange={e=>setCheckIn(e.target.value)}/></span></label>
  <label className="search-field"><CalendarDays size={17}/><span>Check out<input aria-label="Check-out date" type="date" value={checkOut} onChange={e=>setCheckOut(e.target.value)}/></span></label>
  <label className="search-field guests-field"><Users size={18}/><span>Guests<select aria-label="Guests" value={guests} onChange={e=>setGuests(Number(e.target.value))}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n} guest{n>1?'s':''}</option>)}</select></span></label>
  <button className="search-submit" aria-label="Search stays"><Search size={19}/>{compact&&<span>Search</span>}</button>
 </form>
}
