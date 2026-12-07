// Testumgebung: führt eine ELF-Firmware im simavr aus, schickt Bytes über UART0 und
// protokolliert UART-Ausgabe, Pin D4 (LED) und analoge Eingänge.
// Aufruf: harness <firmware.elf> <eingabe.bin> <sekunden> [send_ms] [adc0] [adc2] [adc6] [d6]
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <simavr/sim_avr.h>
#include <simavr/sim_elf.h>
#include <simavr/avr_uart.h>
#include <simavr/avr_ioport.h>
#include <simavr/avr_adc.h>

static avr_t *avr;
static unsigned char *in; static long inLen, inPos;
static int xon = 1;
static unsigned long sendAfterCycles;
static int lastD4 = -1;

static void uart_out(struct avr_irq_t *irq, uint32_t value, void *param) {
  putchar(value & 0xff); fflush(stdout);
}
static void uart_xon(struct avr_irq_t *irq, uint32_t value, void *param) { xon = 1; }
static void uart_xoff(struct avr_irq_t *irq, uint32_t value, void *param) { xon = 0; }
static void d4_change(struct avr_irq_t *irq, uint32_t value, void *param) {
  if ((int)value != lastD4) { lastD4 = value; printf("\n[t=%lums D4=%u]\n", (unsigned long)(avr->cycle / 16000), value); }
}

int main(int argc, char **argv) {
  elf_firmware_t f = {{0}};
  if (elf_read_firmware(argv[1], &f)) { fprintf(stderr, "ELF?\n"); return 1; }
  strcpy(f.mmcu, "atmega328p"); f.frequency = 16000000;
  avr = avr_make_mcu_by_name(f.mmcu);
  avr_init(avr); avr_load_firmware(avr, &f);
  FILE *fi = fopen(argv[2], "rb"); fseek(fi, 0, SEEK_END); inLen = ftell(fi); rewind(fi);
  in = malloc(inLen + 1); fread(in, 1, inLen, fi); fclose(fi);
  double secs = atof(argv[3]);
  sendAfterCycles = (argc > 4 ? atol(argv[4]) : 300) * 16000UL;
  int adc0 = argc > 5 ? atoi(argv[5]) : 2500, adc2 = argc > 6 ? atoi(argv[6]) : 300, adc6 = argc > 7 ? atoi(argv[7]) : 2000;
  int d6 = argc > 8 ? atoi(argv[8]) : 0;

  uint32_t flags = 0;
  avr_ioctl(avr, AVR_IOCTL_UART_GET_FLAGS('0'), &flags);
  flags &= ~AVR_UART_FLAG_STDIO;
  avr_ioctl(avr, AVR_IOCTL_UART_SET_FLAGS('0'), &flags);
  avr_irq_register_notify(avr_io_getirq(avr, AVR_IOCTL_UART_GETIRQ('0'), UART_IRQ_OUTPUT), uart_out, NULL);
  avr_irq_register_notify(avr_io_getirq(avr, AVR_IOCTL_UART_GETIRQ('0'), UART_IRQ_OUT_XON), uart_xon, NULL);
  avr_irq_register_notify(avr_io_getirq(avr, AVR_IOCTL_UART_GETIRQ('0'), UART_IRQ_OUT_XOFF), uart_xoff, NULL);
  avr_irq_register_notify(avr_io_getirq(avr, AVR_IOCTL_IOPORT_GETIRQ('D'), 4), d4_change, NULL);
  // Analogwerte in mV (5 V Referenz)
  avr_raise_irq(avr_io_getirq(avr, AVR_IOCTL_ADC_GETIRQ, ADC_IRQ_ADC0), adc0);
  avr_raise_irq(avr_io_getirq(avr, AVR_IOCTL_ADC_GETIRQ, ADC_IRQ_ADC2), adc2);
  avr_raise_irq(avr_io_getirq(avr, AVR_IOCTL_ADC_GETIRQ, ADC_IRQ_ADC6), adc6);
  avr_raise_irq(avr_io_getirq(avr, AVR_IOCTL_IOPORT_GETIRQ('D'), 6), d6);

  unsigned long end = (unsigned long)(secs * 16000000.0);
  unsigned long nextByte = sendAfterCycles;
  int state = cpu_Running;
  while (avr->cycle < end && state != cpu_Done && state != cpu_Crashed) {
    state = avr_run(avr);
    if (inPos < inLen && avr->cycle >= nextByte && xon) {
      avr_raise_irq(avr_io_getirq(avr, AVR_IOCTL_UART_GETIRQ('0'), UART_IRQ_INPUT), in[inPos++]);
      nextByte = avr->cycle + 1400;  // ~115200 Baud
    }
  }
  printf("\n[Ende nach %lu ms, Zustand %d]\n", (unsigned long)(avr->cycle / 16000), state);
  return 0;
}
