import { Bike, Bird, Bus, Car, Cat, Dog, Luggage, Motorbike, PersonStanding, Plane, Sailboat, TrainFront, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  person: PersonStanding,
  vehicle: Car,
  bicycle: Bike,
  bus: Bus,
  motorcycle: Motorbike,
  dog: Dog,
  bird: Bird,
  boat: Sailboat,
  cat: Cat,
  train: TrainFront,
  airplane: Plane,
  suitcase: Luggage,
};

export const TargetIcon = ({ value, className = "h-5 w-5" }: { value: string; className?: string }) => {
  const Icon = ICONS[value];
  return Icon ? <Icon className={className} strokeWidth={1.75} aria-hidden="true" /> : null;
};
