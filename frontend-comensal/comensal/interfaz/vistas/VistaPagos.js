import {
  escape,
  formatearDinero,
  qrImage
} from "./UtilidadesVista.js";

export class VistaPagos {

  payment(table, order, checkout, error = "", busy = false, demo = false) {

    this.render(`
      <section class="receipt">

        <p class="eyebrow">
          ${escape(table.nombre)} · Pago individual
        </p>

        <h1>¿Cómo prefieres pagar?</h1>

        ${error ? `
          <p class="notice error" role="alert">
            ${escape(error)}
          </p>
        ` : ""}

        <div class="method-list"
          role="group"
          aria-label="Método de pago">

          <button
            type="button"
            class="method-card"
            data-action="method"
            data-method="efectivo"
            aria-pressed="${checkout.method === "efectivo"}"
            ${busy ? "disabled" : ""}>

            <strong>Efectivo</strong>

            <span>Seleccionar pago en efectivo.</span>

          </button>

          <button
            type="button"
            class="method-card"
            data-action="method"
            data-method="qr"
            aria-pressed="${checkout.method === "qr"}"
            ${busy ? "disabled" : ""}>

            <strong>QR</strong>

            <span>Seleccionar pago mediante QR.</span>

          </button>

        </div>

        ${checkout.method ? `

          <div class="panel pay-panel">

            <h2>
              ${checkout.method === "efectivo"
                ? "Pago en efectivo"
                : "Pago con QR"}
            </h2>

            <div class="pay-row">

              <span>Consumo confirmado</span>

              <strong>
                ${formatearDinero(order.total)}
              </strong>

            </div>

            <div class="field">

              <label for="tip-input">
                Propina para el mesero (opcional)
              </label>

              <input
                id="tip-input"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                placeholder="0,00"
                value="${escape(checkout.tipText)}"
                aria-describedby="tip-help tip-error"
                aria-invalid="${Boolean(checkout.error)}"
                ${busy ? "disabled" : ""}
              />

              <p class="helper" id="tip-help">
                Un gesto si lo deseas. No es una obligación.
              </p>

              <p class="error-text"
                id="tip-error"
                role="alert">
                ${escape(checkout.error)}
              </p>

            </div>

            <div class="pay-row">

              <span>Propina</span>

              <strong id="tip-amount">
                ${formatearDinero(checkout.tip())}
              </strong>

            </div>

            <div class="pay-row pay-grand">

              <span>Total a pagar estimado</span>

              <strong id="pay-total">
                ${formatearDinero(checkout.total())}
              </strong>

            </div>

            <button
              class="btn btn-primary btn-full"
              data-action="pay"
              ${busy || checkout.error ? "disabled" : ""}>

              ${busy
                ? "Procesando…"
                : checkout.method === "efectivo"
                  ? "Pagar en efectivo"
                  : "Pagar con QR"}

            </button>

            ${!demo ? `
              <p class="helper">
                Pago aún no disponible.
              </p>
            ` : ""}

          </div>

        ` : ""}

        <button
          class="btn btn-secondary payment-back"
          data-action="back-receipt"
          ${busy ? "disabled" : ""}>

          Volver a mi pedido

        </button>

      </section>
    `, true);
  }

  pending(table, payment, demo = false, error = "") {

    const cash = payment.metodo === "efectivo";
    const qr = qrImage(payment.qrUrl);

    this.render(`
      <section class="receipt">

        <div class="receipt-head">

          <p class="eyebrow">
            ${escape(table.nombre)} · Pago pendiente
          </p>

          <h1>
            ${cash
              ? "El mesero va en camino"
              : qr
                ? "Tu QR de pago"
                : "Pago con QR pendiente"}
          </h1>

          <p>
            ${demo
              ? cash
              ? "Simulación de pago en efectivo. Se confirmará en 20 segundos. No se realizará un cobro real."
              : "Simulación de pago mediante QR. Se confirmará en 10 segundos. No se realizará un cobro real."
              : "El pago todavía no está confirmado."}
          </p>

        </div>

        <div class="panel">

          ${error ? `
            <p class="notice error" role="alert">
              ${escape(error)}
            </p>
          ` : ""}

          ${!cash && qr ? `
            <div class="qr-wrap">
              <img src="${escape(qr)}"
                alt="Código QR de pago" />
            </div>
          ` : ""}

          <div class="pay-row">

            <span>Consumo</span>

            <strong>
              ${formatearDinero(
                payment.totalPagar - payment.propina
              )}
            </strong>

          </div>

          <div class="pay-row">

            <span>Propina voluntaria</span>

            <strong>
              ${formatearDinero(payment.propina)}
            </strong>

          </div>

          <div class="pay-row pay-grand">

            <span>Total</span>

            <strong>
              ${formatearDinero(payment.totalPagar)}
            </strong>

          </div>

          ${!demo ? `
            <div class="receipt-actions">
              <button class="btn btn-primary"
                data-action="check-payment">
                ${cash ? "Verificar estado" : "Verificar pago"}
              </button>
            </div>
          ` : ""}

        </div>

      </section>
    `, true);
  }

  thankYou(demo = false, method = "") {

    this.setTable(null);

    this.render(`
      <section class="center-state panel">

        <span class="check-mark" aria-hidden="true">✓</span>

        <p class="eyebrow">DEVORA</p>

        <h1>Gracias por tu visita</h1>

        ${demo ? `
          <p>Pago simulado. No se realizó ningún cobro real.</p>
        ` : ""}

        <p>¡Te esperamos otro día!</p>

        <button
          class="btn btn-primary"
          data-action="home">

          Volver al inicio

        </button>

      </section>
    `, true);
  }
}