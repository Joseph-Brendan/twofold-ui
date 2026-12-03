import {
  BookingForm,
  CheckoutButton,
  ConfirmAction,
  OptionPicker,
  SearchBox,
  SignupForm,
} from "twofold-ui";
import {
  cancelConsequence,
  contactFields,
  demoDate,
  depositAmount,
  getSlots,
  lengthOptions,
  onBook,
  onCancelBooking,
  onContactSubmit,
  onPayDeposit,
  searchFilters,
  searchHairstyles,
  services,
} from "./salon";

export function App() {
  return (
    <>
      <header className="salon-header">
        <div className="salon-shell salon-header-inner">
          <p className="salon-brand">Ada's Braids</p>
          <p className="salon-place">Abuja, Nigeria</p>
        </div>
      </header>

      <main>
        <section className="salon-hero">
          <div className="salon-shell">
            <p className="salon-kicker">Braids, care and calm</p>
            <h1>Ada's Braids, Abuja</h1>
            <p className="salon-lede">
              A small salon for neat braids, kind hands and a quiet chair.
            </p>
            <p className="salon-note">
              Demo booking date: 5 December 2026. All data stays in this browser
              and resets when you reload.
            </p>
          </div>
        </section>

        <section className="salon-services">
          <div className="salon-shell">
            <h2>Services and prices</h2>
            <ul className="salon-service-list">
              {services.map((service) => (
                <li className="salon-service" key={service.id}>
                  <div>
                    <h3>{service.label}</h3>
                    <p>{service.description}</p>
                    {service.available === false ? (
                      <p className="salon-muted">
                        {service.unavailableReason ?? "Unavailable right now"}
                      </p>
                    ) : null}
                  </div>
                  <p className="salon-price">{service.price}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="salon-search" tabIndex={-1}>
          <div className="salon-shell">
            <h2>Find a style</h2>
            <p className="salon-search-copy">
              Search by name or keyword, then filter by length.
            </p>
            <SearchBox
              label="Hairstyles"
              placeholder="Try box braids"
              filters={searchFilters}
              onSearch={searchHairstyles}
            />
          </div>
        </section>

        <section className="salon-booking" tabIndex={-1}>
          <div className="salon-shell salon-booking-inner">
            <p className="salon-kicker">Book a chair</p>
            <p>
              Choose a service and a free time. The form checks availability
              before it saves anything.
            </p>

            <div className="salon-length">
              <OptionPicker
                label="Braids length"
                helpText="Longer lengths add extra sitting time."
                defaultValue="mid-back"
                options={lengthOptions}
              />
            </div>

            <BookingForm
              services={services}
              getSlots={getSlots}
              onBook={onBook}
              defaultService="box-braids"
              defaultDate={demoDate}
            />

            <div className="salon-deposit">
              <h3>Pay a deposit</h3>
              <p>
                A ₦5,000 deposit holds your chair. This demo never takes a real
                payment.
              </p>
              <CheckoutButton
                amount={depositAmount}
                currency="NGN"
                itemLabel="Deposit for your appointment"
                buttonLabel="Pay deposit"
                onPay={onPayDeposit}
              />
            </div>

            <div className="salon-cancel">
              <h3>Cancel a booking</h3>
              <p>
                This demo booking can be cancelled once. The button asks before
                anything changes.
              </p>
              <ConfirmAction
                actionName="cancel_booking"
                buttonLabel="Cancel my booking"
                consequence={cancelConsequence}
                onConfirm={onCancelBooking}
              />
            </div>
          </div>
        </section>

        <section className="salon-contact">
          <div className="salon-shell salon-contact-inner">
            <h2>Contact us</h2>
            <p>
              Send a message and we will reply. The salon keeps this demo in
              memory only.
            </p>
            <SignupForm
              label="Contact us"
              submitLabel="Send message"
              fields={contactFields}
              onSubmit={onContactSubmit}
            />
          </div>
        </section>
      </main>

      <footer className="salon-footer">
        <div className="salon-shell">
          <p>Ada's Braids, Abuja. Open Monday to Saturday, 9:00 to 18:00.</p>
        </div>
      </footer>
    </>
  );
}
