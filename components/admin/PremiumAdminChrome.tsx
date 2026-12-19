'use client';
import {useSyncExternalStore} from 'react';
import Image from 'next/image';
import {createPortal} from 'react-dom';
import Link from 'next/link';
import {LuChevronRight,LuLayoutDashboard,LuUserRound} from 'react-icons/lu';

type Identity={name:string;role:string};
export function PremiumAdminProfile({name,role}:Identity){return <Link href="/admin/account" className="premium-admin-profile" aria-label={`Account settings for ${name}`}><span className="premium-admin-profile__icon"><LuUserRound aria-hidden="true"/></span><span><strong>{name}</strong><small>{role}</small></span></Link>;}
export function PremiumAdminBrand(){return <Link href="/admin" className="premium-admin-brand" aria-label="Omana Projects dashboard"><Image src="/images/omana-projects-crm-logo.jpeg" width={48} height={50} alt="Omana Projects"/><span><strong>OMANA PROJECTS</strong><small>ADMIN WORKSPACE</small></span></Link>;}
export function PremiumAdminBreadcrumb({includeCurrent=true}:{includeCurrent?:boolean}){return <nav className="premium-admin-breadcrumb" aria-label="Breadcrumb"><Link href="/admin">Workspace</Link><LuChevronRight aria-hidden="true"/>{includeCurrent&&<span aria-current="page">Dashboard</span>}</nav>;}
const subscribe=()=>()=>{};
/** Enhances only the existing root dashboard chrome; native navigation and controls remain mounted. */
export default function PremiumAdminChrome(identity:Identity){
 const hydrated=useSyncExternalStore(subscribe,()=>true,()=>false);
 if(!hydrated)return null;
 const nav=document.querySelector('.nav__wrap'),header=document.querySelector('.app-header__actions'),breadcrumb=document.querySelector('.app-header__step-nav-wrapper');
 if(!nav||!header||!breadcrumb)return null;
 const targets={nav,header,breadcrumb};
 return <>{createPortal(<><PremiumAdminBrand/><Link className="premium-admin-home" href="/admin" aria-current="page"><LuLayoutDashboard aria-hidden="true"/>Dashboard Overview</Link></>,targets.nav)}{createPortal(<PremiumAdminProfile {...identity}/>,targets.header)}{createPortal(<PremiumAdminBreadcrumb includeCurrent={false}/>,targets.breadcrumb)}</>;
}
