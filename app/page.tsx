import AgeGate from "@/components/AgeGate";
import Backdrop from "@/components/Backdrop";
import Shop from "@/components/Shop";
import { listProducts } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [products, shop] = await Promise.all([listProducts(), getSettings()]);
  return (
    <>
      <Backdrop />
      <AgeGate>
        <Shop initialProducts={products} initialShop={shop} sellerWhatsapp={process.env.SELLER_WHATSAPP ?? ""} />
      </AgeGate>
    </>
  );
}
