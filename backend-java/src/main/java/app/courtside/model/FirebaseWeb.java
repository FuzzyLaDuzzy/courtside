package app.courtside.model;

/** What a browser needs to sign up for alerts: Firebase's public settings, no secrets. */
public record FirebaseWeb(String apiKey, String projectId, String messagingSenderId, String appId, String vapidKey) {}
