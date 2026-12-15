import {createRoot} from "react-dom/client";
import {BannerCarousel} from "../../src/features/storefront/layouts/vitrine2/banner-carousel";
import "../../src/features/storefront/layouts/vitrine2/home.css";
const shop="94000000-0000-4000-8000-000000000001";
const media=(id:string)=>"/api/media?"+new URLSearchParams({key:"vitrina-media/"+shop+"/logo/94000000-0000-4000-8000-"+id+".webp"});
function Harness(){
 return <div data-layout-boundary="vitrine2"><main className="v2-home" style={{containerType:"inline-size",width:"100%"}}>
  <div className="v2-device-banners">
   <div className="v2-device-banner-desktop"><BannerCarousel urls={[media("000000000020")]} title="Banner desktop" lazy priority/></div>
   <div className="v2-device-banner-mobile"><BannerCarousel urls={[media("000000000021")]} title="Banner mobile" lazy priority/></div>
  </div>
 </main></div>;
}
createRoot(document.getElementById("root")!).render(<Harness/>);
