import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const assert = (condition, status, message) => {
  if (!condition) throw new ApiError(status, message);
};

/** Someone edited the item between an admin opening it and deciding on it. */
export const CHANGED = "This was changed after you opened it. Please look again.";

export const notFound = (req, res) =>
  res.status(404).json({ success: false, message: "Route not found" });

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = err.message;
  let errors;

  if (err instanceof ZodError) {
    status = 400;
    errors = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    message = errors[0] ? `${errors[0].field || "input"}: ${errors[0].message}` : "Invalid input";
  } else if (err.name === "CastError" || err.name === "ValidationError") {
    status = 400;
    message = "Invalid input";
  } else if (err.code === 11000) {
    status = 409;
    message = "This record already exists";
  } else if (status >= 500) {
    console.error(`${req.method} ${req.path}`, err);
    message = "Something went wrong. Please try again.";
  }
  res.status(status).json({ success: false, message, ...(errors && { errors }) });
};
