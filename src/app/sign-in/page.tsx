import { SignInScreen } from '@/components/SignInScreen'

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const params = await searchParams
  const initialError =
    params.error === 'callback'
      ? 'Sign-in could not be completed. Please try again.'
      : params.error === 'config'
        ? 'Sign-in is not configured on this deployment.'
        : ''
  return <SignInScreen initialError={initialError} />
}
