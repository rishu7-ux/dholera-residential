"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useAuth} from "@payloadcms/ui";
import {LuLayoutDashboard} from "react-icons/lu";
import "./crm-dashboard.css";
type Office={id:string|number;name?:string|null;code?:string|null;active?:boolean|null};
type User={role?:string;office?:string|number|{id?:string|number}|null;salespersonType?:string};
async function allPages<T>(path:string,signal:AbortSignal):Promise<T[]>{
  const rows:T[]=[];
  for(let page=1;;page++){
    const separator=path.includes("?")?"&":"?";
    const response=await fetch(`${path}${separator}limit=100&page=${page}&depth=0`,{credentials:"same-origin",cache:"no-store",signal});
    if(!response.ok)throw new Error("CRM navigation unavailable");
    const result=await response.json() as {docs:T[];hasNextPage:boolean};
    if(!Array.isArray(result.docs))throw new Error("Invalid CRM navigation response");
    rows.push(...result.docs);
    if(!result.hasNextPage)return rows;
  }
}
export default function CrmNavLink(){
  const {user}=useAuth<User>();const [offices,setOffices]=useState<Office[]>([]);
  const [individuals,setIndividuals]=useState<{id:string;name?:string}[]>([]);
  useEffect(()=>{
    if(!user||(user.role&&!["super-admin","team-leader","salesperson"].includes(user.role)))return;
    const controller=new AbortController();
    void allPages<Office>("/api/crm-offices?where[active][equals]=true",controller.signal)
      .then(result=>{if(!controller.signal.aborted)setOffices(result.filter(office=>office.active===true))})
      .catch(()=>{});
    return ()=>controller.abort();
  },[user]);
  useEffect(()=>{
    if(!user|| (user.role&&user.role!=="super-admin"))return;
    const controller=new AbortController();
    void allPages<{id:string;name?:string}>("/api/users?where[role][equals]=salesperson&where[salespersonType][equals]=individual",controller.signal)
      .then(result=>{if(!controller.signal.aborted)setIndividuals(result)})
      .catch(()=>{});
    return ()=>controller.abort();
  },[user]);
  if(!user||(user.role&&!["super-admin","team-leader","salesperson"].includes(user.role)))return null;
  if(user.salespersonType==="individual")return <Link href="/admin/crm-dashboard?scope=individual" className="crm-admin-entry"><LuLayoutDashboard aria-hidden="true"/> My Sales CRM</Link>;
  const assigned=typeof user.office==="object"?String(user.office?.id||""):String(user.office||"");
  const admin=!user.role||user.role==="super-admin";
  const visible=admin?offices:offices.filter(office=>String(office.id)===assigned);
  if(!visible.length && !individuals.length)return <Link href="/admin/crm-dashboard" className="crm-admin-entry"><LuLayoutDashboard aria-hidden="true"/> Sales CRM</Link>;
  return <>{visible.map(office=><Link key={String(office.id)} href={`/admin/crm-dashboard?office=${encodeURIComponent(String(office.code||"").trim().toLowerCase())}`} className="crm-admin-entry"><LuLayoutDashboard aria-hidden="true"/> {office.name||office.code} Sales CRM</Link>)}
    {admin&&individuals.map(person=><Link key={person.id} href={`/admin/crm-dashboard?scope=individual&person=${encodeURIComponent(person.id)}`} className="crm-admin-entry"><LuLayoutDashboard aria-hidden="true"/> {person.name||"Individual"} Sales CRM</Link>)}
    {admin&&<Link href="/admin/collections/users?where%5BsalespersonType%5D%5Bequals%5D=individual" className="crm-admin-entry">Individual Salespersons</Link>}
    {admin&&<Link href="/admin/collections/users/create?individual=1" className="crm-admin-entry">Create Individual Salesperson</Link>}
  </>;
}
