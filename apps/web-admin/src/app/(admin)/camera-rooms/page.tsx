import { redirect } from 'next/navigation';

/** Eski manzil: kamera xonalari endi umumiy «Xonalar» sahifasida. */
export default function CameraRoomsRedirect() {
  redirect('/rooms');
}
