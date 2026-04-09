import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CreateOrganizationDto } from '@repo/shared';

import { Alert, AlertDescription } from '../ui/alert.js';
import { Button } from '../ui/button.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { useCreateOrganization } from '../../features/auth/hooks.js';
import { errorMessage } from '../../lib/error-messages.js';

interface CreateOrganizationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateOrganizationDialog({
  open,
  onOpenChange,
}: CreateOrganizationDialogProps) {
  const createOrg = useCreateOrganization();
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateOrganizationDto>({
    resolver: zodResolver(CreateOrganizationDto),
    defaultValues: { name: '' },
  });

  const onSubmit = handleSubmit((values) => {
    setSuccessMessage(null);
    createOrg.mutate(values, {
      onSuccess: (data) => {
        setSuccessMessage(`Organización "${data.organization.name}" creada`);
        reset();
        const timer = setTimeout(() => {
          onOpenChange(false);
          setSuccessMessage(null);
        }, 800);
        return () => clearTimeout(timer);
      },
    });
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      reset();
      setSuccessMessage(null);
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nueva organización</DialogTitle>
        </DialogHeader>
        <DialogDescription>
          Crea una nueva organización. Serás el owner automáticamente.
        </DialogDescription>
        <form onSubmit={onSubmit} className="px-6 pb-0 space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="org-name">Nombre</Label>
            <Input
              id="org-name"
              type="text"
              placeholder="Mi empresa"
              {...register('name')}
            />
            {errors.name ? (
              <p className="text-xs text-danger-600">{errors.name.message}</p>
            ) : null}
          </div>

          {createOrg.isError ? (
            <Alert variant="danger">
              <AlertDescription>{errorMessage(createOrg.error)}</AlertDescription>
            </Alert>
          ) : null}

          {successMessage ? (
            <Alert variant="success">
              <AlertDescription>{successMessage}</AlertDescription>
            </Alert>
          ) : null}
        </form>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => handleOpenChange(false)}
            disabled={createOrg.isPending}
          >
            Cancelar
          </Button>
          <Button
            onClick={onSubmit}
            disabled={createOrg.isPending}
          >
            {createOrg.isPending ? 'Creando…' : 'Crear'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
