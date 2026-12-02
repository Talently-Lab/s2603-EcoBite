import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import type { CartItem } from "../components/detailRestaurant/OrderSummary";
import { DeliveryAddressSection } from "../components/checkout/direction";
import { PaymentMethodSection } from "../components/checkout/method-page";
import { CheckoutOrderSummary } from "../components/checkout/CheckoutOrderSummary";
import { GlobalAlert } from "../components/ui/GlobalAlert";
import { HeroTitle } from "../components/ui/HeroTitle";
import { CheckoutConfirmationModal } from "../components/checkout/CheckoutConfirmationModal";
import { useCart } from "../contexts/CartContext";
import { getDeliveryCost, type OrderConfirmationTotals } from "../services/orders";
import { Loader } from "../components/ui/Loader";

interface CheckoutPageProps {
  items: CartItem[];
}

export function CheckoutPage({ items }: CheckoutPageProps) {
  const navigate = useNavigate();
  const { createOrders, isLoading: isCartLoading } = useCart();
  const [purchasedItems, setPurchasedItems] = useState<CartItem[]>([]);
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);
  const [confirmedCo2Saved, setConfirmedCo2Saved] = useState<number | null>(
    null,
  );
  const [selectedZone, setSelectedZone] = useState<number | null>(null);
  const [deliveryCost, setDeliveryCost] = useState<number | null>(null);
  const [isDeliveryCostLoading, setIsDeliveryCostLoading] = useState(false);
  const [deliveryCostError, setDeliveryCostError] = useState<string | null>(null);
  const [confirmedOrderTotals, setConfirmedOrderTotals] =
    useState<OrderConfirmationTotals | null>(null);
  const deliveryCostRequest = useRef<AbortController | null>(null);
  const deliveryOrderCount =
    new Set(items.map((item) => item.cartId).filter((id) => id !== undefined))
      .size || 1;
  const estimatedDeliveryCost =
    deliveryCost === null ? null : deliveryCost * deliveryOrderCount;

  useEffect(() => {
    return () => deliveryCostRequest.current?.abort();
  }, []);

  function handleZoneChange(zoneId: number | null) {
    setSelectedZone(zoneId);
    setValidationMessage(null);
    deliveryCostRequest.current?.abort();
    setDeliveryCost(null);
    setDeliveryCostError(null);

    if (zoneId === null) {
      setIsDeliveryCostLoading(false);
      return;
    }

    const controller = new AbortController();
    deliveryCostRequest.current = controller;
    setIsDeliveryCostLoading(true);
    getDeliveryCost(zoneId, controller.signal)
      .then((cost) => {
        if (!controller.signal.aborted) setDeliveryCost(cost);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setDeliveryCostError(
          error instanceof Error
            ? error.message
            : "No se pudo consultar el costo de envío.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsDeliveryCostLoading(false);
      });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;
    setShowValidationErrors(true);

    if (items.length === 0) {
      setValidationMessage("Tu carrito está vacío. Agregá productos antes de confirmar.");
      return;
    }

    const formData = new FormData(event.currentTarget);
    const street = formData.get("street")?.toString().trim();
    const city = formData.get("city")?.toString().trim();
    const zone = Number(formData.get("zone"));
    const paymentMethod = formData.get("paymentMethod")?.toString();

    if (!street || !city || !zone) {
      setValidationMessage(
        "Completá la dirección, la ciudad y la zona para confirmar el pedido.",
      );
      return;
    }
    if (deliveryCost === null || isDeliveryCostLoading || deliveryCostError) {
      setValidationMessage(
        deliveryCostError ??
          "Esperá a que se calcule el costo de envío antes de confirmar.",
      );
      return;
    }

    setValidationMessage(null);
    setIsLoading(true);
    setPurchasedItems(items);
    void createOrders({
      id_zona: zone,
      tipo_pago: paymentMethod === "cash" ? "efectivo" : "tarjeta",
      direccion_entrega: `${street}, ${city}`,
      piso_entrega: formData.get("apartment")?.toString().trim() || undefined,
      indicacion_entrega: formData.get("instructions")?.toString().trim() || undefined,
    }).then((result) => {
      setConfirmedCo2Saved(result.co2Saved);
      setConfirmedOrderTotals({
        subtotal: result.subtotal,
        deliveryCost: result.deliveryCost,
        total: result.total,
      });
      setIsLoading(false);
      setIsConfirmationOpen(true);
    }).catch((error: unknown) => {
      setIsLoading(false);
      setValidationMessage(error instanceof Error ? error.message : "No se pudo confirmar el pedido.");
    });
  }

  function goToConfirmation() {
    setIsConfirmationOpen(false);
    navigate("/confirmacion", {
      state: {
        items: purchasedItems,
        savedCo2Kg: confirmedCo2Saved,
        orderTotals: confirmedOrderTotals,
      },
    });
  }

  if (isCartLoading) {
    return (
      <main className="flex min-h-[50vh] items-center justify-center">
        <Loader label="Cargando tu carrito" />
      </main>
    );
  }

  if (items.length === 0 && !isLoading && !isConfirmationOpen) {
    return <Navigate to="/carrito" replace />;
  }

  return (
    <main className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
      <HeroTitle>Checkout</HeroTitle>
      {/* <HeroDescription>
        Completá los datos para preparar tu pedido
      </HeroDescription> */}
      {validationMessage && (
        <GlobalAlert
          className="mt-4 w-full"
          variant="error"
          message={validationMessage}
        />
      )}
      <form className="mt-8" onSubmit={handleSubmit} noValidate aria-busy={isLoading}>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-3">
          <div className="flex flex-col gap-6 lg:col-span-2">
            <DeliveryAddressSection
              showValidationErrors={showValidationErrors}
              zoneId={selectedZone}
              onZoneChange={handleZoneChange}
            />
            <PaymentMethodSection />
          </div>
          <CheckoutOrderSummary
            items={items}
            isLoading={isLoading}
            deliveryCost={estimatedDeliveryCost}
            isDeliveryCostLoading={isDeliveryCostLoading}
            deliveryCostError={deliveryCostError}
            deliveryOrderCount={deliveryOrderCount}
          />
        </div>
      </form>
      <CheckoutConfirmationModal
        isOpen={isConfirmationOpen}
        onClose={goToConfirmation}
        onViewOrder={goToConfirmation}
      />
    </main>
  );
}
