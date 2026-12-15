/** Same support destination in the platform chrome and the mobile navigation sheet. */
export function PlatformSupportLink({mobile=false}:{mobile?:boolean}){
 return <a className="platform-support" data-platform-support-link="" data-shell-support={mobile||undefined} href="https://wa.me/5562992513595" aria-label="Suporte da Katáluu pelo WhatsApp" target="_blank" rel="noopener noreferrer">
   <span>Suporte</span><img src="/storefront-brands/whatsapp.svg" alt="" width={28} height={28}/>
 </a>;
}
