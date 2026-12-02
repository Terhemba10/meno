import { SettingsView } from "./settings-view";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { hasSample, notificationPrefs } from "@/server/repo";
import { setupState } from "@/server/setup";
import { emailBlocked } from "@/server/email";
import { backupLeft } from "@/server/auth/twofa";
import { Security } from "./security";
import { sellerStats } from "@/server/seller/seller";
import { SellerCap } from "./seller-cap";
import { DeleteAccount } from "./delete-account";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const u = await requireUser();
  const d = (await db());
  return (
    <div className="space-y-6">
    <SettingsView
      user={{
        name: u.name ?? "",
        email: u.email,
        timezone: u.timezone,
        display_currency: u.display_currency,
        paused: !!u.paused,
        check_interval_h: u.check_interval_h,
        x402_daily_cap: u.x402_daily_cap,
        approval_timer_min: u.approval_timer_min,
        summary_time: u.summary_time,
        send_everything: !!u.send_everything,
        llm_provider: u.llm_provider,
        telegram: !!u.telegram_chat_id,
        auto_checks_per_day: u.auto_checks_per_day,
        max_booking_usd: u.max_booking_usd,
        emailOk: !emailBlocked(u.email),
      }}
      prefs={await notificationPrefs(d, u.id)}
      setup={await setupState(d, u)}
      hasSample={await hasSample(d, u.id)}
      erc8004Id={process.env.MENO_ERC8004_AGENT_ID || null}
    />
      <Security emailOk={!emailBlocked(u.email)} totp={!!u.totp_on} email={!!u.email2fa_on} backupLeft={u.totp_on ? await backupLeft(d, u.id) : 0} />
      {process.env.OWNER_EMAIL && u.email === process.env.OWNER_EMAIL.trim().toLowerCase() ? <SellerCap {...await sellerStats(d)} /> : null}
      <DeleteAccount />
    </div>
  );
}
