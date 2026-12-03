import type {ReactNode} from 'react';
import '../globals.css';
// Registration links and sessions must never enter public-site analytics or chatbot scripts.
export default function BrokerLayout({children}:{children:ReactNode}){return <html lang="en"><body>{children}</body></html>}
