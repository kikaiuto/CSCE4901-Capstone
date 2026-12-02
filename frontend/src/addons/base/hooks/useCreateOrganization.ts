import { useCallback, useState } from "react";
import { useMutation } from "@/core/app/data";
import {
  createOrganization,
  type NewOrganization,
  type Session,
} from "@/core/app/session";
import { ApiError } from "@/core/lib/api";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

const EMAIL_PATTERN = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;

type FieldName = keyof NewOrganization;

export type CreateOrganizationErrors = Partial<
  Record<FieldName | "form", string>
>;

const SERVER_FIELDS: Record<string, FieldName> = {
  organization_name: "organizationName",
  full_name: "fullName",
  email: "email",
  password: "password",
};

const FIELD_MESSAGES: Record<FieldName, string> = {
  organizationName: "Enter an organization name of up to 150 characters",
  fullName: "Enter your name, up to 200 characters",
  email: "Enter a valid email address",
  password: `Use ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters`,
};

const NAME_TAKEN =
  "An organization with this name already exists. Choose another name.";
const UNREACHABLE =
  "Can't reach the server. Check your connection and try again.";
const UNKNOWN = "Something went wrong. Try again.";

const EMPTY: NewOrganization = {
  organizationName: "",
  fullName: "",
  email: "",
  password: "",
};

export function validate(input: NewOrganization): CreateOrganizationErrors {
  const errors: CreateOrganizationErrors = {};
  if (!input.organizationName.trim())
    errors.organizationName = "Enter an organization name";
  if (!input.fullName.trim()) errors.fullName = "Enter your name";
  if (!input.email.trim()) errors.email = "Enter your email";
  else if (!EMAIL_PATTERN.test(input.email.trim().toLowerCase()))
    errors.email = FIELD_MESSAGES.email;
  if (!input.password) errors.password = "Enter a password";
  else if (
    input.password.length < MIN_PASSWORD_LENGTH ||
    input.password.length > MAX_PASSWORD_LENGTH
  ) {
    errors.password = FIELD_MESSAGES.password;
  }
  return errors;
}

function fieldsIn(details: Record<string, unknown>): FieldName[] {
  const detail = details.detail;
  if (!Array.isArray(detail)) return [];
  return detail.flatMap((item) => {
    const loc = (item as { loc?: unknown }).loc;
    if (!Array.isArray(loc)) return [];
    const field = loc.map((part) => SERVER_FIELDS[String(part)]).find(Boolean);
    return field ? [field] : [];
  });
}

export function describeCreateFailure(
  error: unknown,
): CreateOrganizationErrors {
  if (!(error instanceof ApiError)) return { form: UNKNOWN };
  if (error.code === "network") return { form: UNREACHABLE };
  if (error.status === 409) return { organizationName: NAME_TAKEN };
  if (error.status === 422) {
    const fields = fieldsIn(error.details);
    if (fields.length === 0) return { form: error.message };
    return Object.fromEntries(
      fields.map((field) => [field, FIELD_MESSAGES[field]]),
    );
  }
  return { form: error.message };
}

export function useCreateOrganization() {
  const [values, setValues] = useState<NewOrganization>(EMPTY);
  const [errors, setErrors] = useState<CreateOrganizationErrors>({});
  const mutation = useMutation<NewOrganization, Session>(createOrganization);

  const setValue = useCallback((field: FieldName, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) =>
      current[field] || current.form
        ? { ...current, [field]: undefined, form: undefined }
        : current,
    );
  }, []);

  const submit = useCallback(async (): Promise<Session | null> => {
    if (mutation.pending) return null;

    const problems = validate(values);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return null;

    try {
      return await mutation.run({
        organizationName: values.organizationName.trim(),
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        password: values.password,
      });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError")
        return null;
      setErrors(describeCreateFailure(cause));
      return null;
    }
  }, [values, mutation]);

  return { values, setValue, errors, submitting: mutation.pending, submit };
}
