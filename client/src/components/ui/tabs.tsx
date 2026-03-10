import * as React from 'react';
import { cn } from '@/lib/utils';

interface TabsProps {
  value: string;
  onValueChange: (value: string) => void;
  children: React.ReactNode;
  className?: string;
}

function Tabs({ value, onValueChange, children, className }: TabsProps) {
  return (
    <div className={cn('flex flex-col', className)} data-value={value} data-onchange={undefined}>
      {React.Children.map(children, (child) => {
        if (React.isValidElement(child)) {
          return React.cloneElement(child as React.ReactElement<{ value?: string; activeValue?: string; onValueChange?: (v: string) => void }>, {
            activeValue: value,
            onValueChange,
          });
        }
        return child;
      })}
    </div>
  );
}

function TabsList({ children, className, activeValue, onValueChange }: {
  children: React.ReactNode;
  className?: string;
  activeValue?: string;
  onValueChange?: (v: string) => void;
}) {
  return (
    <div className={cn('inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground', className)}>
      {React.Children.map(children, (child) => {
        if (React.isValidElement(child)) {
          return React.cloneElement(child as React.ReactElement<{ activeValue?: string; onValueChange?: (v: string) => void }>, {
            activeValue,
            onValueChange,
          });
        }
        return child;
      })}
    </div>
  );
}

function TabsTrigger({ value, children, className, activeValue, onValueChange }: {
  value: string;
  children: React.ReactNode;
  className?: string;
  activeValue?: string;
  onValueChange?: (v: string) => void;
}) {
  const isActive = activeValue === value;
  return (
    <button
      type="button"
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isActive ? 'bg-background text-foreground shadow' : 'hover:text-foreground/80',
        className,
      )}
      onClick={() => onValueChange?.(value)}
    >
      {children}
    </button>
  );
}

function TabsContent({ value, children, className, activeValue }: {
  value: string;
  children: React.ReactNode;
  className?: string;
  activeValue?: string;
}) {
  if (activeValue !== value) return null;
  return <div className={cn('mt-2 animate-fade-in', className)}>{children}</div>;
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
