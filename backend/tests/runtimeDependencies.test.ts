import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import sharp from "sharp";
import { validatePassword } from "../src/core/utils/password-validator";

test("password validation reports issues without returning the submitted value", () => {
  const result = validatePassword("tiny", true);
  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);
  assert.ok(result.errors.every(message => !message.includes("tiny")));
  assert.deepEqual(validatePassword("Example7!fixture", true), { valid: true, errors: [] });
});

test("runtime image codec can encode and read a synthetic PNG", async () => {
  const image = await sharp({ create: { width: 3, height: 2, channels: 3, background: "#336699" } })
    .png().toBuffer();
  const metadata = await sharp(image).metadata();
  assert.deepEqual([metadata.format, metadata.width, metadata.height], ["png", 3, 2]);
});

test("outbound message rendering works without contacting SMTP", async () => {
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const info = await transport.sendMail({
    from: "from@example.test", to: "to@example.test", subject: "Fixture", text: "Synthetic message",
  });
  assert.match(info.message.toString(), /Subject: Fixture/);
  assert.match(info.message.toString(), /Synthetic message/);
});
