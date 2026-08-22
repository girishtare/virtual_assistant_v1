import { useTheme } from "@/hooks/useTheme"
import logoLight from "@/assets/Logo_light.png"
import logoDark from "@/assets/Logo_dark.png"

export function Logo() {
  const { theme } = useTheme()

  return (
    <img
      src={theme === "dark" ? logoDark : logoLight}
      alt="Assistant logo"
      className="pointer-events-none fixed top-1/2 left-1/2 h-[10vw] w-[10vw] -translate-x-1/2 -translate-y-1/2 select-none"
    />
  )
}
