interface ErrorScreenProps {
  title?: string;
  message?: string;
}

export function ErrorScreen({
  title = 'Something went wrong',
  message = 'Please try refreshing the page.',
}: ErrorScreenProps) {
  return (
    <div className="flex h-full w-full items-center justify-center p-8">
      <div className="max-w-md rounded-lg border border-danger-500/20 bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-neutral-900">{title}</h1>
        <p className="mt-2 text-sm text-neutral-500">{message}</p>
      </div>
    </div>
  );
}
