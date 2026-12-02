import { describe, expect, it } from "vitest";
import { ApiError } from "@/core/lib/api";
import { describeCreateFailure, validate } from "./useCreateOrganization";

const filled = {
  organizationName: "Birchwood Supply",
  fullName: "Ada Birch",
  email: "ada@birchwood.test",
  password: "birchwood-password",
};

describe("validate", () => {
  it("accepts a complete form", () => {
    expect(validate(filled)).toEqual({});
  });

  it("names every missing field", () => {
    expect(
      Object.keys(
        validate({
          organizationName: " ",
          fullName: "",
          email: "",
          password: "",
        }),
      ).sort(),
    ).toEqual(["email", "fullName", "organizationName", "password"]);
  });

  it("refuses a malformed email and a short password", () => {
    expect(
      validate({ ...filled, email: "ada@birchwood", password: "short" }),
    ).toEqual({
      email: "Enter a valid email address",
      password: "Use 12 to 128 characters",
    });
  });
});

describe("describeCreateFailure", () => {
  it("puts a taken name on the name field", () => {
    expect(
      describeCreateFailure(new ApiError(409, "conflict", "taken")),
    ).toEqual({
      organizationName:
        "An organization with this name already exists. Choose another name.",
    });
  });

  it("maps server validation to the fields it names", () => {
    const error = new ApiError(
      422,
      "validation_error",
      "The request was not valid",
      {
        detail: [{ loc: ["body", "email"] }, { loc: ["body", "password"] }],
      },
    );
    expect(Object.keys(describeCreateFailure(error)).sort()).toEqual([
      "email",
      "password",
    ]);
  });

  it("reports an unreachable server on the form", () => {
    expect(
      describeCreateFailure(new ApiError(0, "network", "offline")),
    ).toEqual({
      form: "Can't reach the server. Check your connection and try again.",
    });
  });
});
