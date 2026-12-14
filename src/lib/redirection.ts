import { NextResponse } from "next/server";

/**
 * Redirection vers un chemin du même site, en Location relative : le navigateur garde l'hôte
 * qu'il a demandé. (En développement, request.url remplace cet hôte par « localhost », ce qui
 * perdrait les cookies de session posés sur 127.0.0.1.)
 */
export function redirigerVers(chemin: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: chemin } });
}
