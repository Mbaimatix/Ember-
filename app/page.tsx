import AgeGate from "@/components/AgeGate";
import Backdrop from "@/components/Backdrop";
import Shop from "@/components/Shop";
import { listProducts } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default function Home() {
  const products = listProducts();
  return (
    <>
      <Backdrop />
      <AgeGate>
        <Shop initialProducts={products} initialShop={getSettings()} sellerWhatsapp={process.env.SELLER_WHATSAPP ?? ""} />
      </AgeGate>
    </>
  );
}
