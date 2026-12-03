# Twofold UI components

This page is generated from `src/guide` by `scripts/generate-docs.mjs`. Do not edit it by hand.

Every component works normally for people and also offers named actions to visiting AI agents.

## BookingForm

An accessible booking form with a free time check and a booking submit action.

Replaces: A booking form with a service, date, free time, name and email.

Import: `import { BookingForm } from "twofold-ui";`

Risk levels: check_availability (read), book_appointment (change)

### Props

- services (readonly { id: string; label: string; description?: string; available?: boolean; unavailableReason?: string }[], required): Services a person or agent can choose.
- getSlots ((date: string, serviceId: string) => readonly (string | { time: string; available: boolean })[] | Promise<...>, required): Looks up free times for a date and service. Keep your current lookup function.
- onBook ((booking: { service: string; date: string; time: string; name: string; email: string }) => { reference: string } | HandlerFailure | Promise<...>, required): Creates the booking and returns a reference. Keep your current booking function.
- label (string, optional): Form heading and tool context. Default: "Book an appointment".
- defaultService (string, optional): Service id selected at first render.
- defaultDate (string, optional): Initial date as YYYY-MM-DD.
- actionNames ({ checkAvailability?: string; book?: string }, optional): Custom agent action names for this instance.
- disabled (boolean, optional): Disables the form and unregisters both agent actions. Default: false.
- className (string, optional): Extra class on the form.
- onResult ((result: ActionResult) => void, optional): Called after every person or agent attempt.

### Example

```tsx
<BookingForm
  services={services}
  getSlots={getSlots}
  onBook={onBook}
  defaultService="box-braids"
/>
```

### Connect it to your existing logic

Keep your existing free time lookup as getSlots and your existing booking save as onBook. The component calls getSlots with the date and service id, and calls onBook with the chosen details. Return your existing booking reference from onBook.

### Prompt for a coding agent

Use Twofold UI. Replace my booking form with the Twofold BookingForm. Keep my existing free time lookup and booking logic, and connect them to getSlots and onBook.

---

## CheckoutButton

A payment button with a formatted amount and duplicate charge protection.

Replaces: A pay or checkout button for a fixed amount.

Import: `import { CheckoutButton } from "twofold-ui";`

Risk level: pay (money)

### Props

- amount (number, required): Whole amount in the smallest currency unit, such as kobo or cents.
- currency (string, required): ISO 4217 currency code such as NGN or USD.
- onPay (() => { reference: string } | HandlerFailure | Promise<...>, required): Runs the payment and returns a reference. Keep your current payment function.
- locale (string, optional): Locale used to format the amount. Default: "en-NG".
- itemLabel (string, optional): Short item name shown beside the amount.
- buttonLabel (string, optional): Custom button text.
- actionName (string, optional): Custom agent action name. Default: "pay".
- disabled (boolean, optional): Disables the button and unregisters the action. Default: false.
- className (string, optional): Extra class on the root container.
- onResult ((result: ActionResult) => void, optional): Called after every payment attempt.

### Example

```tsx
<CheckoutButton
  amount={2500000}
  currency="NGN"
  itemLabel="Braids deposit"
  onPay={onPay}
/>
```

### Connect it to your existing logic

Keep your existing payment call as onPay. It must open the payment provider's own checkout where the person approves, or charge only after your server confirms approval. An agent must send confirm: true before onPay runs. Return the reference your payment system already gives you. If you return HandlerFailure.message, write one plain sentence for the person. Keep the amount in the smallest unit and pass the matching currency code. Use a new React key after a successful payment when you want a fresh payment.

### Prompt for a coding agent

Use Twofold UI. Replace my payment button with the Twofold CheckoutButton. Keep my existing payment call and connect it to onPay, using my current amount and currency. Make sure onPay opens the payment provider's own checkout where the person approves, or charges only after my server confirms approval. If it returns HandlerFailure.message, write one plain sentence for the person.

---

## OptionPicker

An accessible radio group for a size, plan or other choice.

Replaces: A radio group, size picker or plan picker.

Import: `import { OptionPicker } from "twofold-ui";`

Risk level: choose_option (change)

### Props

- label (string, required): Visible group heading and tool context.
- options (readonly { value: string; label: string; description?: string; available?: boolean; unavailableReason?: string }[], required): Choices shown to people. Unavailable choices show their reason.
- value (string, optional): Controlled selected value.
- defaultValue (string, optional): Initial selection when uncontrolled.
- onChange ((value: string) => void | HandlerFailure | Promise<...>, optional): Called when the person or agent chooses an option.
- name (string, optional): Radio group name.
- helpText (string, optional): Extra guidance under the group heading.
- actionName (string, optional): Custom agent action name. Default: "choose_option".
- disabled (boolean, optional): Disables all choices and unregisters the action. Default: false.
- className (string, optional): Extra class on the fieldset.
- onResult ((result: ActionResult) => void, optional): Called after every change attempt.

### Example

```tsx
<OptionPicker
  label="Braids length"
  options={lengths}
  value={length}
  onChange={setLength}
/>
```

### Connect it to your existing logic

Keep your current selected value state and setter. Pass the value to value and the setter to onChange. Put your existing choices in options, and mark sold out choices with available: false plus a short unavailableReason.

### Prompt for a coding agent

Use Twofold UI. Replace my choice picker with the Twofold OptionPicker. Keep my existing selected value state and connect it to value and onChange.

---

## SearchBox

A search field with optional filters and a safe results list.

Replaces: A search input and results list.

Import: `import { SearchBox } from "twofold-ui";`

Risk level: search (read)

### Props

- onSearch ((query: string, filters: Readonly<Record<string, string>>) => readonly { id: string; title: string; summary: string; url: string }[] | HandlerFailure | Promise<...>, required): Runs the search and returns matching items. Keep your current search function.
- label (string, optional): Visible search label and tool context. Default: "Search".
- placeholder (string, optional): Placeholder inside the search field.
- buttonLabel (string, optional): Submit button text. Default: "Search".
- filters (readonly { id: string; label: string; options: readonly { value: string; label: string }[] }[], optional): Optional dropdown filters with fixed allowed values.
- defaultQuery (string, optional): Initial search words. Default: "".
- actionName (string, optional): Custom agent action name. Default: "search".
- disabled (boolean, optional): Disables the field, filters and button and unregisters the action. Default: false.
- className (string, optional): Extra class on the search root.
- onResult ((result: ActionResult) => void, optional): Called after every search attempt.

### Example

```tsx
<SearchBox
  label="Hairstyles"
  filters={searchFilters}
  onSearch={searchHairstyles}
/>
```

### Connect it to your existing logic

Keep your existing search call as onSearch. It receives the search words and an object of chosen filter values. Return your current items as objects with id, title, summary and url. The component handles safe links and a plain text result list.

### Prompt for a coding agent

Use Twofold UI. Replace my search field and results list with the Twofold SearchBox. Keep my existing search call and connect it to onSearch.

---

## SignupForm

A contact or sign-up form with phone normalization and person-only consent.

Replaces: A contact form or sign-up form.

Import: `import { SignupForm } from "twofold-ui";`

Risk level: submit_form (change)

### Props

- fields (readonly { name: string; type: "name" | "email" | "phone" | "message" | "checkbox"; label: string; required?: boolean; helpText?: string; consent?: boolean }[], required): Ordered fields to show and validate.
- onSubmit ((values: Readonly<Record<string, string | boolean>>) => { message?: string } | HandlerFailure | void | Promise<...>, required): Receives trimmed values and normalized phone numbers. Keep your current save function.
- label (string, optional): Form heading and tool context. Default: "Sign up".
- submitLabel (string, optional): Submit button text. Default: "Submit".
- phoneCountry ({ dialCode: string; trunkPrefix: string; nationalDigits: number; example: string }, optional): Country rule for local phone numbers. Default: Nigeria.
- actionName (string, optional): Custom agent action name. Default: "submit_form".
- disabled (boolean, optional): Disables all fields and unregisters the action. Default: false.
- className (string, optional): Extra class on the form.
- onResult ((result: ActionResult) => void, optional): Called after every submit attempt.

### Example

```tsx
<SignupForm
  label="Contact us"
  fields={contactFields}
  onSubmit={saveContact}
/>
```

### Connect it to your existing logic

Keep your existing save function as onSubmit. It receives trimmed strings and true or false for checkboxes. Phone numbers arrive in +2348031234567 form. Mark a checkbox with consent: true when only the person may tick it. Agents cannot tick it.

### Prompt for a coding agent

Use Twofold UI. Replace my contact form with the Twofold SignupForm. Keep my existing submit logic and connect it to onSubmit, using my current fields.

---

## ConfirmAction

A destructive button protected by a confirmation dialog and an agent confirmation input.

Replaces: A destructive cancel, delete or remove button.

Import: `import { ConfirmAction } from "twofold-ui";`

Risk level: developer-chosen action name (irreversible)

### Props

- actionName (string, required): Agent action name, for example cancel_booking.
- buttonLabel (string, required): Text on the destructive button.
- consequence (string, required): One plain sentence saying what will happen. At most 300 characters.
- onConfirm ((details: { reason?: string }) => { message?: string } | HandlerFailure | void | Promise<...>, required): Runs the destructive action after confirmation. Keep your current action here.
- dialogTitle (string, optional): Dialog heading. Default: "Confirm: <buttonLabel>".
- confirmLabel (string, optional): Confirm button text. Default: "Yes, <lowercase buttonLabel>".
- cancelLabel (string, optional): Cancel button text. Default: "Cancel".
- available (boolean, optional): Whether the destructive action is currently available. Default: true.
- unavailableReason (string, optional): Visible reason when available is false. Default: "This action is not available right now.".
- disabled (boolean, optional): Disables the trigger and unregisters the action. Default: false.
- className (string, optional): Extra class on the root container.
- onResult ((result: ActionResult) => void, optional): Called after every confirmation attempt.

### Example

```tsx
<ConfirmAction
  actionName="cancel_booking"
  buttonLabel="Cancel my booking"
  consequence="This cancels the appointment on 5 December at 14:00."
  onConfirm={cancelBooking}
/>
```

### Connect it to your existing logic

Keep your existing destructive function as onConfirm. Put a clear sentence in consequence. People confirm in the dialog. Agents must pass confirm: true and a short reason. Give the component a new React key when a different booking or item should be cancellable.

### Prompt for a coding agent

Use Twofold UI. Replace my destructive cancel button with the Twofold ConfirmAction. Keep my existing cancel logic and connect it to onConfirm.