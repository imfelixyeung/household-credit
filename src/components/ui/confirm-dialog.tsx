"use client";

import { AlertDialog, Button } from "@heroui/react";
import type { ReactNode } from "react";

interface ConfirmDialogProps {
    trigger: ReactNode;
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
    children?: ReactNode;
    isDisabled?: boolean;
    status?: "default" | "accent" | "success" | "warning" | "danger";
}

export function ConfirmDialog({
    children,
    confirmLabel,
    description,
    isDisabled,
    onConfirm,
    status = "danger",
    title,
    trigger,
}: ConfirmDialogProps) {
    return (
        <AlertDialog>
            {trigger}
            <AlertDialog.Backdrop>
                <AlertDialog.Container>
                    <AlertDialog.Dialog className="sm:max-w-[420px]">
                        <AlertDialog.CloseTrigger />
                        <AlertDialog.Header>
                            <AlertDialog.Icon status={status} />
                            <AlertDialog.Heading>{title}</AlertDialog.Heading>
                        </AlertDialog.Header>
                        <AlertDialog.Body>
                            <p className="text-sm">{description}</p>
                            {children}
                        </AlertDialog.Body>
                        <AlertDialog.Footer>
                            <Button slot="close" variant="tertiary">
                                Cancel
                            </Button>
                            <Button
                                isDisabled={isDisabled}
                                slot="close"
                                variant={
                                    status === "danger" ? "danger" : "primary"
                                }
                                onPress={onConfirm}
                            >
                                {confirmLabel}
                            </Button>
                        </AlertDialog.Footer>
                    </AlertDialog.Dialog>
                </AlertDialog.Container>
            </AlertDialog.Backdrop>
        </AlertDialog>
    );
}
