<?php

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class ZAB_Frontend {

	/**
	 * Register frontend hooks.
	 *
	 * @return void
	 */
	public static function init() {
		add_shortcode( 'zab_booking', array( __CLASS__, 'render_booking_shortcode' ) );
		add_shortcode( 'zab_booking_confirmation', array( __CLASS__, 'render_booking_confirmation_shortcode' ) );
	}

	/**
	 * Render booking date picker and slot list.
	 *
	 * @return string
	 */
	public static function render_booking_shortcode() {
		self::enqueue_styles();

		if ( ! class_exists( 'WooCommerce' ) || ! function_exists( 'WC' ) ) {
			return '<div class="zab-booking-widget"><p class="zab-booking-notice zab-booking-notice--error">' . esc_html__( 'Booking form requires WooCommerce. Please install and activate WooCommerce first.', 'zeka-appointment-booking' ) . '</p></div>';
		}

		self::enqueue_assets();

		$today               = ZAB_Time::current_local_date();
		$services            = self::get_services();
		$settings            = ZAB_Settings::get_settings();
		$single_service      = 1 === count( $services ) ? $services[0] : null;
		$single_service_text = $single_service ? self::format_service_label( $single_service ) : '';
		$booking_notice      = self::get_booking_notice();
		$widget_id = wp_unique_id( 'zab-booking-' );

		ob_start();
		?>
		<div class="zab-booking-widget" data-zab-widget="1" id="<?php echo esc_attr( $widget_id ); ?>">
			<header class="zab-booking-widget__header">
				<h3><?php esc_html_e( 'Book an appointment', 'zeka-appointment-booking' ); ?></h3>
				<p><?php esc_html_e( 'Choose a date and time that works for you.', 'zeka-appointment-booking' ); ?></p>
			</header>

			<?php if ( ! empty( $booking_notice ) ) : ?>
				<p class="zab-booking-notice zab-booking-notice--success" role="status">
					<?php echo esc_html( $booking_notice ); ?>
				</p>
			<?php endif; ?>

			<div class="zab-booking-widget__layout">
				<div class="zab-booking-widget__panel">
					<h4 class="zab-booking-widget__step"><span>1</span><?php esc_html_e( 'Booking details', 'zeka-appointment-booking' ); ?></h4>
					<div class="zab-booking-widget__fields">
						<?php if ( count( $services ) > 1 ) : ?>
							<div class="zab-booking-widget__field">
								<label for="<?php echo esc_attr( $widget_id . '-service' ); ?>"><?php esc_html_e( 'Service', 'zeka-appointment-booking' ); ?></label>
								<select id="<?php echo esc_attr( $widget_id . '-service' ); ?>" class="zab-booking-service">
									<?php foreach ( $services as $service ) : ?>
										<option value="<?php echo esc_attr( $service['id'] ); ?>"><?php echo esc_html( self::format_service_label( $service ) ); ?></option>
									<?php endforeach; ?>
								</select>
							</div>
						<?php elseif ( '' !== $single_service_text ) : ?>
							<div class="zab-booking-widget__field">
								<strong><?php esc_html_e( 'Service', 'zeka-appointment-booking' ); ?></strong>
								<p class="zab-booking-service-summary"><?php echo esc_html( $single_service_text ); ?></p>
							</div>
						<?php endif; ?>

						<div class="zab-booking-widget__field">
							<label for="<?php echo esc_attr( $widget_id . '-date' ); ?>"><?php esc_html_e( 'Date', 'zeka-appointment-booking' ); ?></label>
							<input
								id="<?php echo esc_attr( $widget_id . '-date' ); ?>"
								type="text"
								class="zab-booking-date"
								data-min-date="<?php echo esc_attr( $today ); ?>"
								value="<?php echo esc_attr( $today ); ?>"
							/>
						</div>
					</div>
				</div>

				<div class="zab-booking-widget__panel">
					<h4 class="zab-booking-widget__step"><span>2</span><?php esc_html_e( 'Choose a time', 'zeka-appointment-booking' ); ?></h4>
					<?php if ( ! empty( $settings['enable_multiple_appointments'] ) && ! empty( $settings['redirect_to_checkout'] ) ) : ?>
						<label class="zab-booking-multi-toggle">
							<input type="checkbox" class="zab-multi-toggle" />
							<span><?php esc_html_e( 'Book multiple slots in one checkout', 'zeka-appointment-booking' ); ?></span>
						</label>
					<?php endif; ?>
					<div class="zab-slot-results" aria-live="polite"></div>
					<p class="zab-booking-timezone" aria-live="polite"></p>
				</div>
			</div>

			<div class="zab-booking-action">
				<div class="zab-booking-action__summary" aria-live="polite">
					<p class="zab-booking-action__title"><?php esc_html_e( 'Your appointments', 'zeka-appointment-booking' ); ?></p>
					<p class="zab-booking-action__selected" tabindex="-1"><?php esc_html_e( 'Select a time to continue.', 'zeka-appointment-booking' ); ?></p>
					<ul class="zab-booking-action__appointments" hidden></ul>
					<p class="zab-booking-action__hold" hidden><?php esc_html_e( 'Appointments are held temporarily and may expire before checkout.', 'zeka-appointment-booking' ); ?></p>
					<p class="zab-booking-action__feedback" role="status" aria-live="polite"></p>
				</div>
				<button type="button" class="zab-booking-action__button" disabled>
					<?php esc_html_e( 'Proceed to cart', 'zeka-appointment-booking' ); ?>
				</button>
			</div>
			<input type="hidden" class="zab-selected-slot-start" name="zab_selected_slot_start" value="" />
			<input type="hidden" class="zab-selected-slot-end" name="zab_selected_slot_end" value="" />
		</div>
		<?php

		return (string) ob_get_clean();
	}

	/**
	 * Enqueue booking UI script and data.
	 *
	 * @return void
	 */
	private static function enqueue_assets() {
		$services = self::get_services();
		$default_service_id = ! empty( $services[0]['id'] ) ? absint( $services[0]['id'] ) : 0;
		$settings           = ZAB_Settings::get_settings();
		$cart_selection     = array();

		if ( class_exists( 'ZAB_WooCommerce' ) && method_exists( 'ZAB_WooCommerce', 'get_cart_booking_state' ) ) {
			$cart_selection = ZAB_WooCommerce::get_cart_booking_state();
		}

		wp_enqueue_style(
			'flatpickr-style',
			'https://cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.css',
			array(),
			'4.6.13'
		);

		wp_enqueue_script(
			'flatpickr',
			'https://cdn.jsdelivr.net/npm/flatpickr',
			array(),
			'4.6.13',
			true
		);

		$script_rel_path = 'assets/js/zab-booking.js';
		$script_abs_path = ZAB_PLUGIN_DIR . $script_rel_path;
		$script_version  = file_exists( $script_abs_path ) ? (string) filemtime( $script_abs_path ) : ZAB_PLUGIN_VERSION;

		wp_enqueue_script(
			'zab-booking',
			plugins_url( $script_rel_path, ZAB_PLUGIN_FILE ),
			array( 'flatpickr' ),
			$script_version,
			true
		);

		wp_localize_script(
			'zab-booking',
			'zabBookingData',
			array(
				'ajaxUrl'             => admin_url( 'admin-ajax.php' ),
				'nonce'               => wp_create_nonce( 'zab_booking_nonce' ),
				'defaultServiceId'    => $default_service_id,
				'cartSelection'       => $cart_selection,
				'cartUrl'             => wc_get_cart_url(),
				'siteTimezone'        => ZAB_Time::business_timezone_string(),
				'freeServiceBehavior' => isset( $settings['free_service_behavior'] ) ? $settings['free_service_behavior'] : 'checkout',
				'allowMultipleAppointments' => ! empty( $settings['enable_multiple_appointments'] ),
				'redirectToCheckout'  => ! empty( $settings['redirect_to_checkout'] ),
				'labels'              => array(
					'loading'          => __( 'Loading available slots...', 'zeka-appointment-booking' ),
					'noSlots'          => __( 'No times available for this date. Try choosing another date.', 'zeka-appointment-booking' ),
					'error'            => __( 'Could not load available slots.', 'zeka-appointment-booking' ),
					'checkoutError'    => __( 'Could not continue to checkout. Please try another slot.', 'zeka-appointment-booking' ),
					'selectedSlot'     => __( 'Selected', 'zeka-appointment-booking' ),
					'selectedFormat'   => __( 'Selected: %1$s at %2$s - %3$s', 'zeka-appointment-booking' ),
					'selectDateFirst'  => __( 'Please select a date first.', 'zeka-appointment-booking' ),
					'selectSlotFirst'  => __( 'Please select a slot first.', 'zeka-appointment-booking' ),
					'selectionPrompt'  => __( 'Select a time to continue.', 'zeka-appointment-booking' ),
					'singleSelected'   => __( 'Selected appointment', 'zeka-appointment-booking' ),
					'addingToCart'     => __( 'Adding appointment to cart...', 'zeka-appointment-booking' ),
					'addCartError'     => __( 'Could not add the appointment to your cart. Please try again.', 'zeka-appointment-booking' ),
					/* translators: %1$s: service, %2$s: appointment date and time. */
					'selectionWithService' => __( '%1$s — %2$s', 'zeka-appointment-booking' ),
					'removeSelection'  => __( 'Remove', 'zeka-appointment-booking' ),
					/* translators: %s: appointment details. */
					'removeSelectionLabel' => __( 'Remove appointment: %s', 'zeka-appointment-booking' ),
					'removeCartError'  => __( 'Could not remove the appointment from your cart. Refresh the page and try again.', 'zeka-appointment-booking' ),
					'continueCheckout' => __( 'Proceed to cart', 'zeka-appointment-booking' ),
					'processingCheckout' => __( 'Preparing cart...', 'zeka-appointment-booking' ),
					'verificationSent' => __( 'We sent a verification link to your email. Please confirm to finalize your free booking.', 'zeka-appointment-booking' ),
					'multiSelectedFormat' => __( 'Selected %1$d slots on %2$s', 'zeka-appointment-booking' ),
					'multiSelectedGlobalFormat' => __( 'Selected %1$d appointments', 'zeka-appointment-booking' ),
					'noSlotSelected' => __( 'Please select at least one slot.', 'zeka-appointment-booking' ),
					'localTimezoneFormat' => __( 'Times shown in your timezone: %1$s. Business timezone: %2$s.', 'zeka-appointment-booking' ),
					'businessTimezoneFormat' => __( 'Business timezone: %1$s.', 'zeka-appointment-booking' ),
				),
			)
		);
	}

	/**
	 * Enqueue the shared booking and confirmation styles.
	 *
	 * @return void
	 */
	private static function enqueue_styles() {
		$style_rel_path = 'assets/css/zab-booking.css';
		$style_abs_path = ZAB_PLUGIN_DIR . $style_rel_path;
		$style_version  = file_exists( $style_abs_path ) ? (string) filemtime( $style_abs_path ) : ZAB_PLUGIN_VERSION;

		wp_enqueue_style(
			'zab-booking-style',
			plugins_url( $style_rel_path, ZAB_PLUGIN_FILE ),
			array(),
			$style_version
		);
	}

	/**
	 * Get available services for public booking selection.
	 *
	 * @return array
	 */
	private static function get_services() {
		global $wpdb;

		$table_name = $wpdb->prefix . 'booking_services';
		$query      = "SELECT id, name, duration_minutes, price FROM {$table_name} ORDER BY id ASC";
		$results    = $wpdb->get_results( $query, ARRAY_A );

		if ( ! is_array( $results ) ) {
			return array();
		}

		return $results;
	}

	/**
	 * Format service label with duration and price/free text.
	 *
	 * @param array $service Service row.
	 * @return string
	 */
	private static function format_service_label( $service ) {
		$duration = isset( $service['duration_minutes'] ) ? absint( $service['duration_minutes'] ) : 0;
		$price    = isset( $service['price'] ) ? (float) $service['price'] : 0;
		$label    = isset( $service['name'] ) ? (string) $service['name'] : '';

		if ( $duration > 0 ) {
			$label .= ' (' . sprintf( esc_html__( '%d min', 'zeka-appointment-booking' ), $duration ) . ')';
		}

		if ( $price <= 0 ) {
			$label .= ' - ' . esc_html__( 'Free', 'zeka-appointment-booking' );
		} else {
			$currency_symbol = function_exists( 'get_woocommerce_currency_symbol' ) ? get_woocommerce_currency_symbol() : '$';
			$label          .= ' - ' . $currency_symbol . number_format_i18n( $price, 2 );
		}

		return $label;
	}

	/**
	 * Build user-facing notice from booking result query params.
	 *
	 * @return string
	 */
	private static function get_booking_notice() {
		$status = isset( $_GET['zab_booking'] ) ? sanitize_key( wp_unslash( $_GET['zab_booking'] ) ) : '';

		if ( 'verify_sent' === $status ) {
			return __( 'Verification email sent. Please check your inbox to confirm this free booking.', 'zeka-appointment-booking' );
		}

		if ( 'verify_failed' === $status ) {
			return __( 'Verification link is invalid or expired. Please book again to receive a new verification email.', 'zeka-appointment-booking' );
		}

		if ( 'confirmed' !== $status ) {
			return '';
		}

		$appointment_id = isset( $_GET['appointment_id'] ) ? absint( wp_unslash( $_GET['appointment_id'] ) ) : 0;
		$appointment_count = isset( $_GET['appointment_count'] ) ? absint( wp_unslash( $_GET['appointment_count'] ) ) : 0;

		if ( $appointment_count > 1 ) {
			return sprintf(
				/* translators: %d: count */
				__( 'Your %d appointments are confirmed.', 'zeka-appointment-booking' ),
				$appointment_count
			);
		}

		if ( $appointment_id > 0 ) {
			return sprintf(
				/* translators: %d: appointment id */
				__( 'Your appointment is confirmed. Reference #%d.', 'zeka-appointment-booking' ),
				$appointment_id
			);
		}

		return __( 'Your appointment is confirmed.', 'zeka-appointment-booking' );
	}

	/**
	 * Render dedicated booking confirmation page content.
	 *
	 * @return string
	 */
	public static function render_booking_confirmation_shortcode() {
		self::enqueue_styles();

		$status            = isset( $_GET['zab_booking'] ) ? sanitize_key( wp_unslash( $_GET['zab_booking'] ) ) : '';
		$appointment_id    = isset( $_GET['appointment_id'] ) ? absint( wp_unslash( $_GET['appointment_id'] ) ) : 0;
		$appointment_count = isset( $_GET['appointment_count'] ) ? absint( wp_unslash( $_GET['appointment_count'] ) ) : 0;

		if ( 'verify_failed' === $status ) {
			$heading = __( 'Verification failed', 'zeka-appointment-booking' );
			$message = __( 'This verification link is invalid or expired. Please make a new booking to receive a fresh link.', 'zeka-appointment-booking' );
		} elseif ( 'confirmed' === $status ) {
			$heading = __( 'Thank you. Your booking is confirmed.', 'zeka-appointment-booking' );

			if ( $appointment_count > 1 ) {
				$message = sprintf(
					/* translators: %d: appointment count */
					__( 'We confirmed %d appointments for you.', 'zeka-appointment-booking' ),
					$appointment_count
				);
			} elseif ( $appointment_id > 0 ) {
				$message = sprintf(
					/* translators: %d: appointment id */
					__( 'Your appointment reference is #%d.', 'zeka-appointment-booking' ),
					$appointment_id
				);
			} else {
				$message = __( 'Your appointment has been successfully confirmed.', 'zeka-appointment-booking' );
			}
		} else {
			$heading = __( 'Booking confirmation', 'zeka-appointment-booking' );
			$message = __( 'Your booking request was processed.', 'zeka-appointment-booking' );
		}

		$home_url = home_url( '/' );

		ob_start();
		?>
		<div class="zab-booking-widget zab-booking-confirmation">
			<h2><?php echo esc_html( $heading ); ?></h2>
			<p><?php echo esc_html( $message ); ?></p>
			<p><?php esc_html_e( 'We also sent confirmation details to your email if available. If you do not see it, please check spam/promotions folders.', 'zeka-appointment-booking' ); ?></p>
			<p><?php esc_html_e( 'Need help? Contact us and include your appointment reference.', 'zeka-appointment-booking' ); ?></p>
			<p><a class="zab-booking-link" href="<?php echo esc_url( $home_url ); ?>"><?php esc_html_e( 'Back to homepage', 'zeka-appointment-booking' ); ?></a></p>
		</div>
		<?php

		return (string) ob_get_clean();
	}
}
