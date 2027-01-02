import { useLanguage } from '@/i18n'
import { MoneyMovementScreen } from '@/components/MoneyMovement'

export default function Withdraw() {
  useLanguage()
  return <MoneyMovementScreen kind="withdraw" />
}
