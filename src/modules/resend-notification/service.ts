import type {
  Logger,
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types"
import { AbstractNotificationProviderService, MedusaError } from "@medusajs/framework/utils"

type Options = {
  apiKey: string
  from: string
}

type Dependencies = {
  logger: Logger
}

type ResendResponse = {
  id?: string
}

export default class ResendNotificationProviderService extends AbstractNotificationProviderService {
  static identifier = "resend"

  private readonly options_: Options
  private readonly logger_: Logger

  constructor({ logger }: Dependencies, options: Options) {
    super()
    this.options_ = options
    this.logger_ = logger
  }

  static validateOptions(options: Options) {
    if (!options.apiKey || !options.from) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Resend requires an API key and verified sender address"
      )
    }
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    if (notification.channel !== "email") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Resend does not support the '${notification.channel}' channel`
      )
    }
    if (!notification.to || !notification.content?.subject || !notification.content.text) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Resend notifications require a recipient, subject, and text body"
      )
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options_.apiKey}`,
        "Content-Type": "application/json",
        ...(typeof notification.provider_data?.idempotency_key === "string"
          ? { "Idempotency-Key": notification.provider_data.idempotency_key }
          : {}),
      },
      body: JSON.stringify({
        from: notification.from?.trim() || this.options_.from,
        to: [notification.to],
        subject: notification.content.subject,
        text: notification.content.text,
        ...(notification.content.html ? { html: notification.content.html } : {}),
      }),
    })

    if (!response.ok) {
      this.logger_.error(`Resend request failed with HTTP ${response.status}`)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Resend rejected the email request (HTTP ${response.status})`
      )
    }

    const result = (await response.json()) as ResendResponse
    return result.id ? { id: result.id } : {}
  }
}
