import type {
  BookingFormProps,
  CheckoutButtonProps,
  ConfirmActionProps,
  HandlerFailure,
  OptionPickerProps,
  SearchBoxProps,
  SignupFormProps,
} from "twofold-ui";

type BookingService = BookingFormProps["services"][number];

export interface SalonService extends BookingService {
  readonly description: string;
  readonly price: string;
}

export const demoDate = "2026-12-05";
export const depositAmount = 500000;

interface SalonHairstyle {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly url: string;
  readonly length: "short" | "medium" | "long";
}

const hairstyles: readonly SalonHairstyle[] = [
  {
    id: "box-braids",
    title: "Box braids",
    summary: "Neat box braids with a soft finish.",
    url: "#services",
    length: "long",
  },
  {
    id: "knotless",
    title: "Knotless braids",
    summary: "Lightweight knotless braids that are kind to the scalp.",
    url: "#services",
    length: "medium",
  },
  {
    id: "cornrows",
    title: "Cornrows",
    summary: "Clean cornrows in straight lines or a simple pattern.",
    url: "#services",
    length: "short",
  },
  {
    id: "passion-twists",
    title: "Passion twists",
    summary: "Soft twists with a natural texture.",
    url: "#services",
    length: "medium",
  },
  {
    id: "feed-in-braids",
    title: "Feed-in braids",
    summary: "A natural blend with a neat finish.",
    url: "#services",
    length: "long",
  },
];

export const searchFilters: NonNullable<SearchBoxProps["filters"]> = [
  {
    id: "length",
    label: "Length",
    options: [
      { value: "short", label: "Short" },
      { value: "medium", label: "Medium" },
      { value: "long", label: "Long" },
    ],
  },
];

export const searchHairstyles: SearchBoxProps["onSearch"] = async (
  query,
  filters,
) => {
  await delay(150);

  const needle = query.toLowerCase();
  const length = filters.length ?? "";

  return hairstyles
    .filter((hairstyle) => {
      const text = `${hairstyle.title} ${hairstyle.summary}`.toLowerCase();
      const matchesText = text.includes(needle);
      const matchesLength = length.length === 0 || hairstyle.length === length;

      return matchesText && matchesLength;
    })
    .map((hairstyle) => ({
      id: hairstyle.id,
      title: hairstyle.title,
      summary: hairstyle.summary,
      url: hairstyle.url,
    }));
};

export const lengthOptions: OptionPickerProps["options"] = [
  {
    value: "shoulder",
    label: "Shoulder length",
    description: "Sits above the shoulder.",
  },
  {
    value: "mid-back",
    label: "Mid-back",
    description: "Falls to the middle of your back.",
  },
  {
    value: "waist",
    label: "Waist length",
    description: "Falls at the waist.",
    available: false,
    unavailableReason: "Fully booked this week",
  },
];

export const contactFields: SignupFormProps["fields"] = [
  {
    name: "name",
    type: "name",
    label: "Contact name",
    required: true,
  },
  {
    name: "email",
    type: "email",
    label: "Contact email",
    required: true,
  },
  {
    name: "phone",
    type: "phone",
    label: "Phone number",
    required: true,
  },
  {
    name: "message",
    type: "message",
    label: "Message",
    required: true,
  },
  {
    name: "updates",
    type: "checkbox",
    label: "Send me style tips",
    consent: true,
  },
];

export const onContactSubmit: SignupFormProps["onSubmit"] = async (values) => {
  await delay(150);

  const name = typeof values.name === "string" ? values.name : "";

  return {
    message:
      name.length > 0
        ? `Thank you, ${name}. We will reply soon.`
        : "Thank you. We will reply soon.",
  };
};

export const cancelConsequence =
  "This cancels Ada Obi's demo appointment on 5 December 2026 at 12:00.";

export const onCancelBooking: ConfirmActionProps["onConfirm"] = async () => {
  await delay(150);

  return { message: "Your demo booking has been cancelled." };
};

export const services: readonly SalonService[] = [
  {
    id: "box-braids",
    label: "Box braids",
    description: "Neat, long-lasting box braids with a gentle finish.",
    price: "₦25,000",
    available: true,
  },
  {
    id: "knotless",
    label: "Knotless braids",
    description: "Lightweight knotless braids that are kind to the scalp.",
    price: "₦30,000",
    available: true,
  },
  {
    id: "cornrows",
    label: "Cornrows",
    description: "Clean cornrows in straight lines or a simple pattern.",
    price: "₦15,000",
    available: false,
    unavailableReason: "Fully booked this week",
  },
];

const BASE_TIMES: readonly string[] = [
  "09:00",
  "10:00",
  "11:00",
  "13:00",
  "14:00",
  "15:00",
];

interface SalonBooking {
  readonly service: string;
  readonly date: string;
  readonly time: string;
  readonly name: string;
  readonly email: string;
  readonly reference: string;
}

const bookings: SalonBooking[] = [];
const payments: { readonly reference: string }[] = [];
const takenSlots = new Set<string>(["2026-12-05|box-braids|11:00"]);

for (const time of BASE_TIMES) {
  takenSlots.add(`2026-12-06|box-braids|${time}`);
}

function slotKey(date: string, serviceId: string, time: string): string {
  return `${date}|${serviceId}|${time}`;
}

function isTaken(date: string, serviceId: string, time: string): boolean {
  return (
    takenSlots.has(slotKey(date, serviceId, time)) ||
    bookings.some(
      (booking) =>
        booking.date === date &&
        booking.service === serviceId &&
        booking.time === time,
    )
  );
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

export const getSlots: BookingFormProps["getSlots"] = async (
  date,
  serviceId,
) => {
  await delay(120);

  return BASE_TIMES.map((time) => ({
    time,
    available: !isTaken(date, serviceId, time),
  }));
};

export const onBook: BookingFormProps["onBook"] = async (booking) => {
  await delay(120);

  if (isTaken(booking.date, booking.service, booking.time)) {
    const failure: HandlerFailure = {
      ok: false,
      code: "slot_taken",
      message: `${booking.time} was just taken.`,
    };
    return failure;
  }

  const reference = `AB-${String(1001 + bookings.length)}`;

  bookings.push({
    service: booking.service,
    date: booking.date,
    time: booking.time,
    name: booking.name,
    email: booking.email,
    reference,
  });

  return { reference };
};

export const onPayDeposit: CheckoutButtonProps["onPay"] = async () => {
  await delay(300);

  const reference = `DEP-${String(1001 + payments.length)}`;
  payments.push({ reference });

  return { reference };
};
