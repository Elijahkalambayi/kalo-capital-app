import { useLanguage } from '@/i18n'
import { MoneyMovementScreen } from '@/components/MoneyMovement'

export default function Deposit() {
  useLanguage()
  return <MoneyMovementScreen kind="deposit" />
}
