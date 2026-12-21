import type { OrderView } from "@/lib/checkout/client";
import type { ShopLocation } from "@/lib/catalog/shop-locations";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { DeliveryCity, DeliveryWarehouse } from "@/lib/services/nova-poshta.service";

export type DeliveryMethod = "pickup" | "nova" | "courier" | "address";
/** store = pay in the shop on collection. Which methods are offered: canPayBy. */
export type PaymentMethod = "store" | "card" | "invoice";
export type CheckoutContacts = {
  lastName: string; firstName: string; phone: string; email: string;
  isCompany: boolean; companyName: string; edrpou: string;
};
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  store: "Оплата в магазині при отриманні",
  card: "Оплата карткою онлайн",
  invoice: "Безготівковий розрахунок (для юр. осіб і ФОП)",
};
/** Companies and sole traders pay by invoice (it needs their details), everybody else may pay in the shop on pickup. */
export const canPayBy = (method: PaymentMethod, isCompany: boolean, delivery?: DeliveryMethod) =>
  method === "invoice" ? isCompany : method === "store" ? !isCompany && delivery === "pickup" : true;
export const DELIVERY_LABELS: Record<DeliveryMethod, string> = {
  pickup: "Самовивіз з магазину", nova: "Нова Пошта (відділення або поштомат)",
  courier: "Кур’єрська доставка по місту", address: "Адресна доставка по Україні",
};

type Delivery = {
  address?: string;
  method: DeliveryMethod;
  pickupShop: ShopLocation | null;
  city: DeliveryCity | null;
  warehouse: DeliveryWarehouse | null;
};

export const useCheckoutStore = create<{
  order: OrderView | null;
  setOrder: (order: OrderView) => void;
  resetCheckout: () => void;
  contacts: CheckoutContacts | null;
  payment: PaymentMethod | null;
  comment: string;
  editing: boolean;
  setContacts: (contacts: CheckoutContacts) => void;
  setPayment: (payment: PaymentMethod | null) => void;
  setComment: (comment: string) => void;
  setEditing: (editing: boolean) => void;
  delivery: Delivery | null;
  setDelivery: (delivery: Delivery) => void;
}>()(
  persist(
    (set) => ({
      order: null, setOrder: (order) => set({order}),
      resetCheckout: () => set({order: null, contacts: null, delivery: null, payment: null, comment: "", editing: false}),
      contacts: null, payment: null, comment: "", editing: false, delivery: null,
      setContacts: (contacts) => set({ contacts }),
      setPayment: (payment) => set({ payment }),
      setComment: (comment) => set({ comment }),
      setEditing: (editing) => set({ editing }),
      setDelivery: (delivery) => set({ delivery }),
    }),
    {
      name: "checkout-delivery", storage: createJSONStorage(() => sessionStorage), version: 1,
      // Cash on delivery is no longer offered: a customer who had picked it chooses again.
      migrate: (saved) => {
        const state = saved as { payment?: string | null };
        return (state.payment === "cod" ? { ...state, payment: null } : state) as never;
      },
    },
  ),
);
