import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class SpeechService {

  recognition: any;
  isListening: boolean = false;
  transcript: string = '';
  error: string = '';
  private speakTimer: any;

  constructor() {
    // Initialize the SpeechRecognition object
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      this.recognition = new SpeechRecognition();
      this.recognition.lang = 'en-US'; // Set language
      this.recognition.interimResults = false; // Only final results
      this.recognition.maxAlternatives = 1;

      // Event handlers
      this.recognition.onresult = (event: any) => {
        this.transcript = event.results[0][0].transcript;
        console.log('Transcript:', this.transcript);
      };

      this.recognition.onerror = (event: any) => {
        this.error = event.error;
        this.isListening = false;
        console.error('Error:', this.error);
      };

      this.recognition.onend = () => {
      };
    } else {
      console.info('Speech Recognition API is not supported in your browser.');
    }
  }

  startListening() {
    if (this.recognition) {
      this.isListening = true;
      this.recognition.start();
    }
  }

  stopListening() {
    if (this.recognition) {
      this.isListening = false;
      this.recognition.stop();
    }
  }

  speakText(): string {
    if (this.transcript) {
      const utterance = new SpeechSynthesisUtterance(this.transcript);
      utterance.lang = 'en-US';
      window.speechSynthesis.speak(utterance);
    } else {
      alert('No text to speak!');
    }
    return this.transcript;
  }

  speakTextCustom(_transcript: string, lang: string = '') {
    if (!_transcript || !_transcript.trim()) {
      return;
    }

    if (this.speakTimer) {
      clearTimeout(this.speakTimer);
      this.speakTimer = null;
    }

    this.speakTimer = setTimeout(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(_transcript);
        utterance.lang = (lang == '') ? 'en-US' : lang;
        window.speechSynthesis.speak(utterance);
      }
      this.speakTimer = null;
    }, 1000); // Delay by 1 second
  }
}
