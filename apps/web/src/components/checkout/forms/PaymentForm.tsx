"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { canPayBy, useCheckoutStore, type PaymentMethod } from "@/store/checkout-store";

import { saveCheckout } from "@/lib/checkout/client";

export default function PaymentForm() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const { payment, setPayment, contacts, delivery, editing, setEditing } = useCheckoutStore();
  const isCompany = Boolean(contacts?.isCompany);
  const canPayInStore = canPayBy("store", isCompany, delivery?.method);
  const [method, setMethod] = useState<PaymentMethod>(
    payment && canPayBy(payment, isCompany, delivery?.method) ? payment : isCompany ? "invoice" : canPayInStore ? "store" : "card",
  );

  const handleBack = () => {
    setPayment(method);
    router.push("/cart/checkout/delivery");
  };

  const handleSubmit = async () => {
    if (saving) return;
    setPayment(method); setSaving(true); setSaveError("");
    try {
      await saveCheckout('payment'); setEditing(false);
      router.push("/cart/checkout/confirmation");
    } catch (error) { setSaveError((error as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <>
      {saveError && <p role="alert" className="mb-3 text-sm text-red-700">{saveError}</p>}
      <div className="flex flex-col gap-3">
        {canPayInStore && <label
          className={`flex cursor-pointer items-start gap-3 border bg-white px-4 py-4 transition-colors ${
            method === "store"
              ? "border-[#e53935]"
              : "border-[#e0e0e0] hover:border-[#c0c0c0]"
          }`}
        >
          <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
            <div
              className={`h-4 w-4 rounded-full border-2 ${
                method === "store"
                  ? "border-[#e53935] bg-[#e53935]"
                  : "border-[#b0b0b0] bg-white"
              }`}
            >
              {method === "store" && (
                <div className="h-full w-full rounded-full border-2 border-white" />
              )}
            </div>
          </div>

          <div className="flex-1">
            <div className="font-medium leading-tight">
              Оплата в магазині при отриманні
            </div>

            <div className="mt-1.5 text-fs13 leading-snug text-[#777]">
              Менеджер зателефонує, коли замовлення буде готове. Огляньте товар у
              магазині та оплатіть його на місці.
            </div>
          </div>

          <input
            type="radio"
            name="payment"
            checked={method === "store"}
            onChange={() => setMethod("store")}
            className="sr-only"
          />
        </label>}

        <label
          className={`flex cursor-pointer items-start gap-3 border bg-white px-4 py-4 transition-colors ${
            method === "card"
              ? "border-[#e53935]"
              : "border-[#e0e0e0] hover:border-[#c0c0c0]"
          }`}
        >
          <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
            <div
              className={`h-4 w-4 rounded-full border-2 ${
                method === "card"
                  ? "border-[#e53935] bg-[#e53935]"
                  : "border-[#b0b0b0] bg-white"
              }`}
            >
              {method === "card" && (
                <div className="h-full w-full rounded-full border-2 border-white" />
              )}
            </div>
          </div>

          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="font-medium leading-tight">
                Оплата карткою онлайн
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { name: "Visa", file: "visa" },
                  { name: "Mastercard", file: "mastercard" },
                ].map(({ name, file }) => (
                  <span key={file} className="flex h-8 w-[50px] items-center justify-center overflow-hidden border border-[#e0e0e0] bg-white" title={name}>
                    <Image
                      src={`/images/payments/${file}.svg`}
                      alt={name}
                      width={48}
                      height={30}
                      className="h-[30px] w-12 object-contain"
                    />
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-1.5 text-fs13 leading-snug text-[#777]">
              Кошти буде зарезервовано на картці. Списання відбудеться після підтвердження замовлення магазином. Реквізити картки вводяться на сторінці LiqPay.
            </div>
          </div>

          <input
            type="radio"
            name="payment"
            checked={method === "card"}
            onChange={() => setMethod("card")}
            className="sr-only"
          />
        </label>

        {isCompany && <label
          className={`flex cursor-pointer items-start gap-3 border bg-white px-4 py-4 transition-colors ${
            method === "invoice"
              ? "border-[#e53935]"
              : "border-[#e0e0e0] hover:border-[#c0c0c0]"
          }`}
        >
          <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
            <div
              className={`h-4 w-4 rounded-full border-2 ${
                method === "invoice"
                  ? "border-[#e53935] bg-[#e53935]"
                  : "border-[#b0b0b0] bg-white"
              }`}
            >
              {method === "invoice" && (
                <div className="h-full w-full rounded-full border-2 border-white" />
              )}
            </div>
          </div>

          <div className="flex-1">
            <div className="font-medium leading-tight">
              Безготівковий розрахунок (для юр. осіб і ФОП)
            </div>

            <div className="mt-1.5 text-fs13 leading-snug text-[#777]">
              Рахунок-фактура буде надісланий на вказану електронну адресу після
              обробки замовлення менеджером. Пакет документів надається разом із
              товаром.
            </div>
          </div>

          <input
            type="radio"
            name="payment"
            checked={method === "invoice"}
            onChange={() => setMethod("invoice")}
            className="sr-only"
          />
        </label>}
      </div>

      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={handleBack}
          className="border border-[#222] bg-white px-6 py-2.5 text-fs15 font-medium text-[#222] transition hover:bg-[#f5f5f5]"
        >
          Назад
        </button>

        <button
          type="button"
          onClick={handleSubmit} disabled={saving}
          className="bg-[#e53935] px-8 py-2.5 text-fs15 font-medium text-white transition hover:bg-[#d32f2f]"
        >
          {saving ? "Зберігаємо…" : editing ? "Зберегти зміни" : "Продовжити"}
        </button>
      </div>
    </>
  );
}