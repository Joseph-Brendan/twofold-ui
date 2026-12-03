export type GuideRiskLevel = "read" | "change" | "money" | "irreversible";

export interface GuideAction {
  readonly name: string;
  readonly displayName?: string;
  readonly risk: GuideRiskLevel;
}

export interface GuideProp {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly defaultValue?: string;
  readonly description: string;
}

export interface ComponentGuide {
  readonly name: string;
  readonly purpose: string;
  readonly replaces: string;
  readonly importLine: string;
  readonly actions: readonly GuideAction[];
  readonly props: readonly GuideProp[];
  readonly example: string;
  readonly connect: string;
  readonly prompt: string;
}

export const COMPONENT_GUIDES: readonly ComponentGuide[] = [
  {
    name: "BookingForm",
    purpose:
      "An accessible booking form with a free time check and a booking submit action.",
    replaces: "A booking form with a service, date, free time, name and email.",
    importLine: 'import { BookingForm } from "twofold-ui";',
    actions: [
      { name: "check_availability", risk: "read" },
      { name: "book_appointment", risk: "change" },
    ],
    props: [
      {
        name: "services",
        type: "readonly { id: string; label: string; description?: string; available?: boolean; unavailableReason?: string }[]",
        required: true,
        description: "Services a person or agent can choose.",
      },
      {
        name: "getSlots",
        type: "(date: string, serviceId: string) => readonly (string | { time: string; available: boolean })[] | Promise<...>",
        required: true,
        description:
          "Looks up free times for a date and service. Keep your current lookup function.",
      },
      {
        name: "onBook",
        type: "(booking: { service: string; date: string; time: string; name: string; email: string }) => { reference: string } | HandlerFailure | Promise<...>",
        required: true,
        description:
          "Creates the booking and returns a reference. Keep your current booking function.",
      },
      {
        name: "label",
        type: "string",
        required: false,
        defaultValue: '"Book an appointment"',
        description: "Form heading and tool context.",
      },
      {
        name: "defaultService",
        type: "string",
        required: false,
        description: "Service id selected at first render.",
      },
      {
        name: "defaultDate",
        type: "string",
        required: false,
        description: "Initial date as YYYY-MM-DD.",
      },
      {
        name: "actionNames",
        type: "{ checkAvailability?: string; book?: string }",
        required: false,
        description: "Custom agent action names for this instance.",
      },
      {
        name: "disabled",
        type: "boolean",
        required: false,
        defaultValue: "false",
        description: "Disables the form and unregisters both agent actions.",
      },
      {
        name: "className",
        type: "string",
        required: false,
        description: "Extra class on the form.",
      },
      {
        name: "onResult",
        type: "(result: ActionResult) => void",
        required: false,
        description: "Called after every person or agent attempt.",
      },
    ],
    example: `<BookingForm
  services={services}
  getSlots={getSlots}
  onBook={onBook}
  defaultService="box-braids"
/>`,
    connect:
      "Keep your existing free time lookup as getSlots and your existing booking save as onBook. The component calls getSlots with the date and service id, and calls onBook with the chosen details. Return your existing booking reference from onBook.",
    prompt:
      "Use Twofold UI. Replace my booking form with the Twofold BookingForm. Keep my existing free time lookup and booking logic, and connect them to getSlots and onBook.",
  },
  {
    name: "CheckoutButton",
    purpose:
      "A payment button with a formatted amount and duplicate charge protection.",
    replaces: "A pay or checkout button for a fixed amount.",
    importLine: 'import { CheckoutButton } from "twofold-ui";',
    actions: [{ name: "pay", risk: "money" }],
    props: [
      {
        name: "amount",
        type: "number",
        required: true,
        description:
          "Whole amount in the smallest currency unit, such as kobo or cents.",
      },
      {
        name: "currency",
        type: "string",
        required: true,
        description: "ISO 4217 currency code such as NGN or USD.",
      },
      {
        name: "onPay",
        type: "() => { reference: string } | HandlerFailure | Promise<...>",
        required: true,
        description:
          "Runs the payment and returns a reference. Keep your current payment function.",
      },
      {
        name: "locale",
        type: "string",
        required: false,
        defaultValue: '"en-NG"',
        description: "Locale used to format the amount.",
      },
      {
        name: "itemLabel",
        type: "string",
        required: false,
        description: "Short item name shown beside the amount.",
      },
      {
        name: "buttonLabel",
        type: "string",
        required: false,
        description: "Custom button text.",
      },
      {
        name: "actionName",
        type: "string",
        required: false,
        defaultValue: '"pay"',
        description: "Custom agent action name.",
      },
      {
        name: "disabled",
        type: "boolean",
        required: false,
        defaultValue: "false",
        description: "Disables the button and unregisters the action.",
      },
      {
        name: "className",
        type: "string",
        required: false,
        description: "Extra class on the root container.",
      },
      {
        name: "onResult",
        type: "(result: ActionResult) => void",
        required: false,
        description: "Called after every payment attempt.",
      },
    ],
    example: `<CheckoutButton
  amount={2500000}
  currency="NGN"
  itemLabel="Braids deposit"
  onPay={onPay}
/>`,
    connect:
      "Keep your existing payment call as onPay. It must open the payment provider's own checkout where the person approves, or charge only after your server confirms approval. An agent must send confirm: true before onPay runs. Return the reference your payment system already gives you. If you return HandlerFailure.message, write one plain sentence for the person. Keep the amount in the smallest unit and pass the matching currency code. Use a new React key after a successful payment when you want a fresh payment.",
    prompt:
      "Use Twofold UI. Replace my payment button with the Twofold CheckoutButton. Keep my existing payment call and connect it to onPay, using my current amount and currency. Make sure onPay opens the payment provider's own checkout where the person approves, or charges only after my server confirms approval. If it returns HandlerFailure.message, write one plain sentence for the person.",
  },
  {
    name: "OptionPicker",
    purpose: "An accessible radio group for a size, plan or other choice.",
    replaces: "A radio group, size picker or plan picker.",
    importLine: 'import { OptionPicker } from "twofold-ui";',
    actions: [{ name: "choose_option", risk: "change" }],
    props: [
      {
        name: "label",
        type: "string",
        required: true,
        description: "Visible group heading and tool context.",
      },
      {
        name: "options",
        type: "readonly { value: string; label: string; description?: string; available?: boolean; unavailableReason?: string }[]",
        required: true,
        description:
          "Choices shown to people. Unavailable choices show their reason.",
      },
      {
        name: "value",
        type: "string",
        required: false,
        description: "Controlled selected value.",
      },
      {
        name: "defaultValue",
        type: "string",
        required: false,
        description: "Initial selection when uncontrolled.",
      },
      {
        name: "onChange",
        type: "(value: string) => void | HandlerFailure | Promise<...>",
        required: false,
        description: "Called when the person or agent chooses an option.",
      },
      {
        name: "name",
        type: "string",
        required: false,
        description: "Radio group name.",
      },
      {
        name: "helpText",
        type: "string",
        required: false,
        description: "Extra guidance under the group heading.",
      },
      {
        name: "actionName",
        type: "string",
        required: false,
        defaultValue: '"choose_option"',
        description: "Custom agent action name.",
      },
      {
        name: "disabled",
        type: "boolean",
        required: false,
        defaultValue: "false",
        description: "Disables all choices and unregisters the action.",
      },
      {
        name: "className",
        type: "string",
        required: false,
        description: "Extra class on the fieldset.",
      },
      {
        name: "onResult",
        type: "(result: ActionResult) => void",
        required: false,
        description: "Called after every change attempt.",
      },
    ],
    example: `<OptionPicker
  label="Braids length"
  options={lengths}
  value={length}
  onChange={setLength}
/>`,
    connect:
      "Keep your current selected value state and setter. Pass the value to value and the setter to onChange. Put your existing choices in options, and mark sold out choices with available: false plus a short unavailableReason.",
    prompt:
      "Use Twofold UI. Replace my choice picker with the Twofold OptionPicker. Keep my existing selected value state and connect it to value and onChange.",
  },
  {
    name: "SearchBox",
    purpose: "A search field with optional filters and a safe results list.",
    replaces: "A search input and results list.",
    importLine: 'import { SearchBox } from "twofold-ui";',
    actions: [{ name: "search", risk: "read" }],
    props: [
      {
        name: "onSearch",
        type: "(query: string, filters: Readonly<Record<string, string>>) => readonly { id: string; title: string; summary: string; url: string }[] | HandlerFailure | Promise<...>",
        required: true,
        description:
          "Runs the search and returns matching items. Keep your current search function.",
      },
      {
        name: "label",
        type: "string",
        required: false,
        defaultValue: '"Search"',
        description: "Visible search label and tool context.",
      },
      {
        name: "placeholder",
        type: "string",
        required: false,
        description: "Placeholder inside the search field.",
      },
      {
        name: "buttonLabel",
        type: "string",
        required: false,
        defaultValue: '"Search"',
        description: "Submit button text.",
      },
      {
        name: "filters",
        type: "readonly { id: string; label: string; options: readonly { value: string; label: string }[] }[]",
        required: false,
        description: "Optional dropdown filters with fixed allowed values.",
      },
      {
        name: "defaultQuery",
        type: "string",
        required: false,
        defaultValue: '""',
        description: "Initial search words.",
      },
      {
        name: "actionName",
        type: "string",
        required: false,
        defaultValue: '"search"',
        description: "Custom agent action name.",
      },
      {
        name: "disabled",
        type: "boolean",
        required: false,
        defaultValue: "false",
        description:
          "Disables the field, filters and button and unregisters the action.",
      },
      {
        name: "className",
        type: "string",
        required: false,
        description: "Extra class on the search root.",
      },
      {
        name: "onResult",
        type: "(result: ActionResult) => void",
        required: false,
        description: "Called after every search attempt.",
      },
    ],
    example: `<SearchBox
  label="Hairstyles"
  filters={searchFilters}
  onSearch={searchHairstyles}
/>`,
    connect:
      "Keep your existing search call as onSearch. It receives the search words and an object of chosen filter values. Return your current items as objects with id, title, summary and url. The component handles safe links and a plain text result list.",
    prompt:
      "Use Twofold UI. Replace my search field and results list with the Twofold SearchBox. Keep my existing search call and connect it to onSearch.",
  },
  {
    name: "SignupForm",
    purpose:
      "A contact or sign-up form with phone normalization and person-only consent.",
    replaces: "A contact form or sign-up form.",
    importLine: 'import { SignupForm } from "twofold-ui";',
    actions: [{ name: "submit_form", risk: "change" }],
    props: [
      {
        name: "fields",
        type: 'readonly { name: string; type: "name" | "email" | "phone" | "message" | "checkbox"; label: string; required?: boolean; helpText?: string; consent?: boolean }[]',
        required: true,
        description: "Ordered fields to show and validate.",
      },
      {
        name: "onSubmit",
        type: "(values: Readonly<Record<string, string | boolean>>) => { message?: string } | HandlerFailure | void | Promise<...>",
        required: true,
        description:
          "Receives trimmed values and normalized phone numbers. Keep your current save function.",
      },
      {
        name: "label",
        type: "string",
        required: false,
        defaultValue: '"Sign up"',
        description: "Form heading and tool context.",
      },
      {
        name: "submitLabel",
        type: "string",
        required: false,
        defaultValue: '"Submit"',
        description: "Submit button text.",
      },
      {
        name: "phoneCountry",
        type: "{ dialCode: string; trunkPrefix: string; nationalDigits: number; example: string }",
        required: false,
        defaultValue: "Nigeria",
        description: "Country rule for local phone numbers.",
      },
      {
        name: "actionName",
        type: "string",
        required: false,
        defaultValue: '"submit_form"',
        description: "Custom agent action name.",
      },
      {
        name: "disabled",
        type: "boolean",
        required: false,
        defaultValue: "false",
        description: "Disables all fields and unregisters the action.",
      },
      {
        name: "className",
        type: "string",
        required: false,
        description: "Extra class on the form.",
      },
      {
        name: "onResult",
        type: "(result: ActionResult) => void",
        required: false,
        description: "Called after every submit attempt.",
      },
    ],
    example: `<SignupForm
  label="Contact us"
  fields={contactFields}
  onSubmit={saveContact}
/>`,
    connect:
      "Keep your existing save function as onSubmit. It receives trimmed strings and true or false for checkboxes. Phone numbers arrive in +2348031234567 form. Mark a checkbox with consent: true when only the person may tick it. Agents cannot tick it.",
    prompt:
      "Use Twofold UI. Replace my contact form with the Twofold SignupForm. Keep my existing submit logic and connect it to onSubmit, using my current fields.",
  },
  {
    name: "ConfirmAction",
    purpose:
      "A destructive button protected by a confirmation dialog and an agent confirmation input.",
    replaces: "A destructive cancel, delete or remove button.",
    importLine: 'import { ConfirmAction } from "twofold-ui";',
    actions: [
      {
        name: "actionName",
        displayName: "developer-chosen action name",
        risk: "irreversible",
      },
    ],
    props: [
      {
        name: "actionName",
        type: "string",
        required: true,
        description: "Agent action name, for example cancel_booking.",
      },
      {
        name: "buttonLabel",
        type: "string",
        required: true,
        description: "Text on the destructive button.",
      },
      {
        name: "consequence",
        type: "string",
        required: true,
        description:
          "One plain sentence saying what will happen. At most 300 characters.",
      },
      {
        name: "onConfirm",
        type: "(details: { reason?: string }) => { message?: string } | HandlerFailure | void | Promise<...>",
        required: true,
        description:
          "Runs the destructive action after confirmation. Keep your current action here.",
      },
      {
        name: "dialogTitle",
        type: "string",
        required: false,
        defaultValue: '"Confirm: <buttonLabel>"',
        description: "Dialog heading.",
      },
      {
        name: "confirmLabel",
        type: "string",
        required: false,
        defaultValue: '"Yes, <lowercase buttonLabel>"',
        description: "Confirm button text.",
      },
      {
        name: "cancelLabel",
        type: "string",
        required: false,
        defaultValue: '"Cancel"',
        description: "Cancel button text.",
      },
      {
        name: "available",
        type: "boolean",
        required: false,
        defaultValue: "true",
        description: "Whether the destructive action is currently available.",
      },
      {
        name: "unavailableReason",
        type: "string",
        required: false,
        defaultValue: '"This action is not available right now."',
        description: "Visible reason when available is false.",
      },
      {
        name: "disabled",
        type: "boolean",
        required: false,
        defaultValue: "false",
        description: "Disables the trigger and unregisters the action.",
      },
      {
        name: "className",
        type: "string",
        required: false,
        description: "Extra class on the root container.",
      },
      {
        name: "onResult",
        type: "(result: ActionResult) => void",
        required: false,
        description: "Called after every confirmation attempt.",
      },
    ],
    example: `<ConfirmAction
  actionName="cancel_booking"
  buttonLabel="Cancel my booking"
  consequence="This cancels the appointment on 5 December at 14:00."
  onConfirm={cancelBooking}
/>`,
    connect:
      "Keep your existing destructive function as onConfirm. Put a clear sentence in consequence. People confirm in the dialog. Agents must pass confirm: true and a short reason. Give the component a new React key when a different booking or item should be cancellable.",
    prompt:
      "Use Twofold UI. Replace my destructive cancel button with the Twofold ConfirmAction. Keep my existing cancel logic and connect it to onConfirm.",
  },
];

export const COMPONENT_NAMES: readonly string[] = COMPONENT_GUIDES.map(
  (guide) => guide.name,
);

export function findComponentGuide(name: string): ComponentGuide | undefined {
  const wanted = name.trim().toLowerCase();
  return COMPONENT_GUIDES.find((guide) => guide.name.toLowerCase() === wanted);
}
